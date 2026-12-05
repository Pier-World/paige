// Fund Radar pipeline: discover Form D filings, parse + classify them, ingest news, send alerts.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { parseFormD, type FormDFiling } from './formd.ts';
import { classify, isSpvOrWrapper, looksLikeSpvName, normalizeKey, type Classification } from './classify.ts';
import { SecClient, type EdgarHit } from './sec.ts';
import { NEWS_SOURCES, parseGdelt, parseRss, matchFamily, type NewsItem } from './news.ts';
import { deliver, type AlertFund, type AlertNews } from './alerts.ts';

export type RunOptions = {
  /**
   * hourly: new filings + news + alerts. backfill: a past date window, no alerts. enrich: fund-history checks only.
   * reclassify: re-run the classification rules over stored filings (after a rules change), paging by fund id.
   */
  mode: 'hourly' | 'backfill' | 'enrich' | 'reclassify';
  /** reclassify: continue after this fund id (the previous run's `next`). */
  after?: string;
  start?: string;
  end?: string;
  query?: string;
  maxFilings: number;
  skipNews: boolean;
  skipAlerts: boolean;
  /** Epoch ms after which no new filings are started; the rest is left as backlog for the next run. */
  deadline?: number;
};

type RunStats = {
  filings_discovered: number;
  filings_new: number;
  filings_parsed: number;
  funds_new: number;
  tracked_new: number;
  news_new: number;
  alerts_sent: number;
  backlog: number;
  errors: string[];
  /** Soft problems (e.g. one news site rate-limiting us) that don't make the run partial. */
  warnings: string[];
};

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => isoDate(new Date(Date.now() - n * 86_400_000));

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Hourly window start: 3 days back, or further if the last successful hourly run is older than that
 * (e.g. the job was down), capped at 14 days so one run can't balloon.
 */
async function hourlyWindowStart(db: SupabaseClient): Promise<string> {
  const { data } = await db
    .from('fund_radar_runs')
    .select('started_at')
    .eq('trigger', 'hourly')
    .in('status', ['ok', 'partial'])
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = data?.started_at ? new Date(data.started_at).getTime() : 0;
  const days = last ? Math.ceil((Date.now() - last) / 86_400_000) + 1 : 3;
  return daysAgo(Math.min(Math.max(days, 3), 14));
}

/** Filings whose document fetch or parse failed earlier (e.g. SEC throttling) are retried on later runs, any age. */
async function failedFilings(db: SupabaseClient, limit = 50): Promise<EdgarHit[]> {
  const { data } = await db
    .from('fund_radar_filings')
    .select('accession, cik, form_type, filed_on, entity_name')
    .not('parse_error', 'is', null)
    .order('filed_on', { ascending: true })
    .limit(limit);
  return (data ?? []).map((r) => ({
    accession: r.accession,
    cik: r.cik,
    form: r.form_type,
    fileDate: r.filed_on,
    displayName: r.entity_name,
    bizLocation: null,
  }));
}

async function discover(db: SupabaseClient, sec: SecClient, opts: RunOptions): Promise<EdgarHit[]> {
  const byAccession = new Map<string, EdgarHit>();
  if (opts.mode === 'backfill') {
    const hits = await sec.searchFormD({
      start: opts.start ?? daysAgo(30),
      end: opts.end ?? daysAgo(0),
      query: opts.query ?? '"Pooled Investment Fund"',
      maxPages: 100,
    });
    hits.forEach((h) => byAccession.set(h.accession, h));
  } else {
    // Real-time feed first (newest filings), then the search index over a 3-day overlap window so a
    // missed or failed hour is recovered automatically.
    const [latest, recent] = await Promise.all([
      sec.latestFormD(100).catch((e) => {
        console.warn('latest feed failed', e);
        return [] as EdgarHit[];
      }),
      sec.searchFormD({ start: opts.start ?? (await hourlyWindowStart(db)), end: opts.end ?? daysAgo(0) }),
    ]);
    [...(await failedFilings(db)), ...recent, ...latest].forEach((h) => byAccession.set(h.accession, h));
  }
  return [...byAccession.values()];
}

async function unseen(db: SupabaseClient, hits: EdgarHit[]): Promise<EdgarHit[]> {
  const seen = new Set<string>();
  for (const part of chunk(hits.map((h) => h.accession), 200)) {
    const { data, error } = await db.from('fund_radar_filings').select('accession').in('accession', part).is('parse_error', null);
    if (error) throw error;
    data!.forEach((r) => seen.add(r.accession));
  }
  return hits.filter((h) => !seen.has(h.accession));
}

type Parsed = { hit: EdgarHit; filing: FormDFiling; cls: Classification } | { hit: EdgarHit; error: string };

function fundRow(f: FormDFiling, c: Classification, hit: EdgarHit) {
  return {
    cik: f.cik || hit.cik,
    name: f.entityName || hit.displayName,
    previous_names: f.previousNames,
    family_name: c.familyName,
    fund_number: c.fundNumber,
    program_key: c.programKey,
    vehicle_role: c.vehicleRole,
    strategy: c.strategy,
    form_d_fund_type: f.investmentFundType,
    industry_group: f.industryGroup,
    is_tracked: c.isTracked,
    exclusion_reason: c.exclusionReason,
    manager_firm: c.managerFirm,
    managers: c.managers,
    related_persons: f.relatedPersons,
    sales_recipients: f.salesRecipients,
    street: f.street,
    city: f.city,
    state_or_country: f.stateOrCountry,
    state_or_country_description: f.stateOrCountryDescription,
    zip: f.zip,
    phone: f.phone,
    entity_type: f.entityType,
    jurisdiction: f.jurisdiction,
    year_of_inc: f.yearOfInc,
    year_of_inc_bucket: f.yearOfIncBucket,
    offering_amount: f.offeringAmount,
    offering_indefinite: f.offeringIndefinite,
    amount_sold: f.amountSold,
    amount_remaining: f.amountRemaining,
    minimum_investment: f.minimumInvestment,
    total_investors: f.totalInvestors,
    aggregate_nav_range: f.aggregateNavRange,
    date_of_first_sale: /^\d{4}-\d{2}-\d{2}$/.test(f.dateOfFirstSale ?? '') ? f.dateOfFirstSale : null,
    first_sale_yet_to_occur: f.firstSaleYetToOccur,
    exemptions: f.exemptions,
    tags: c.tags,
    priority: c.priority,
    latest_filed_on: hit.fileDate,
    latest_accession: hit.accession,
  };
}

/** Applies one parsed filing to the funds table. Older filings never overwrite newer data. */
async function upsertFund(
  db: SupabaseClient,
  p: Extract<Parsed, { filing: FormDFiling }>,
  stats: RunStats,
  opts: Pick<RunOptions, 'mode'>,
) {
  const { filing: f, cls: c, hit } = p;
  const cik = f.cik || hit.cik;
  const { data: existing, error } = await db
    .from('fund_radar_funds')
    .select('id, first_filed_on, latest_filed_on, filing_count, review_status')
    .eq('cik', cik)
    .maybeSingle();
  if (error) throw error;

  const row = fundRow(f, c, hit);
  if (!existing) {
    const { data, error: insErr } = await db
      .from('fund_radar_funds')
      .insert({
        ...row,
        first_filed_on: hit.fileDate,
        filing_count: 1,
        is_new_raise: !f.isAmendment,
        // Funds loaded by a backfill are history, not news: they never trigger a Slack alert.
        alerted_at: opts.mode === 'backfill' ? new Date().toISOString() : null,
      })
      .select('id')
      .single();
    if (insErr) throw insErr;
    stats.funds_new++;
    if (c.isTracked) stats.tracked_new++;
    return { id: data.id as string, inserted: true };
  }

  const isNewer = !existing.latest_filed_on || hit.fileDate >= existing.latest_filed_on;
  const patch: Record<string, unknown> = {
    filing_count: (existing.filing_count ?? 0) + 1,
    first_filed_on: !existing.first_filed_on || hit.fileDate < existing.first_filed_on ? hit.fileDate : existing.first_filed_on,
  };
  // An original Form D older than anything we had means this is (still) a new raise we first saw via an amendment.
  if (!f.isAmendment && (!existing.first_filed_on || hit.fileDate <= existing.first_filed_on)) patch.is_new_raise = true;
  const { error: updErr } = await db
    .from('fund_radar_funds')
    .update(isNewer ? { ...row, ...patch } : patch)
    .eq('id', existing.id);
  if (updErr) throw updErr;
  return { id: existing.id as string, inserted: false };
}

async function ingestFilings(db: SupabaseClient, sec: SecClient, hits: EdgarHit[], opts: RunOptions, stats: RunStats) {
  // Oldest first so amendments apply on top of originals and a backlog drains in order.
  const queue = [...hits].sort((a, b) => a.fileDate.localeCompare(b.fileDate) || a.accession.localeCompare(b.accession));
  const batch = queue.slice(0, opts.maxFilings);
  stats.backlog = queue.length - batch.length;
  const newPrograms = new Map<string, ProgramRef>();

  for (const [i, hit] of batch.entries()) {
    if (opts.deadline && Date.now() > opts.deadline) {
      stats.backlog += batch.length - i;
      break;
    }
    const docUrl = SecClient.primaryDocUrl(hit.cik, hit.accession);
    let parsed: Parsed;
    try {
      const filing = parseFormD(await sec.get(docUrl, 'application/xml'));
      parsed = { hit, filing, cls: classify(filing) };
    } catch (e) {
      parsed = { hit, error: String((e as Error)?.message ?? e).slice(0, 500) };
    }

    let fundId: string | null = null;
    if ('filing' in parsed && parsed.cls.isPooledFund) {
      try {
        const res = await upsertFund(db, parsed, stats, opts);
        fundId = res.id;
        if (res.inserted && parsed.cls.isTracked && !parsed.filing.isAmendment && !isSpvOrWrapper(parsed.cls.tags)) {
          const entry: ProgramRef = newPrograms.get(parsed.cls.programKey) ?? {
            programKey: parsed.cls.programKey,
            familyName: parsed.cls.familyName,
            managerFirm: parsed.cls.managerFirm,
            managers: [],
            firstFiledOn: hit.fileDate,
          };
          entry.managers = [...new Set([...entry.managers, ...parsed.cls.managers])];
          newPrograms.set(parsed.cls.programKey, entry);
        }
      } catch (e) {
        stats.errors.push(`${hit.accession}: ${(e as Error).message}`);
        continue; // leave unrecorded so the next run retries it
      }
    }

    const f = 'filing' in parsed ? parsed.filing : null;
    const { error } = await db.from('fund_radar_filings').upsert({
      accession: hit.accession,
      cik: hit.cik,
      fund_id: fundId,
      form_type: f?.submissionType ?? hit.form,
      is_amendment: f?.isAmendment ?? hit.form === 'D/A',
      filed_on: hit.fileDate,
      entity_name: f?.entityName ?? hit.displayName,
      industry_group: f?.industryGroup ?? null,
      offering_amount: f?.offeringAmount ?? null,
      amount_sold: f?.amountSold ?? null,
      total_investors: f?.totalInvestors ?? null,
      document_url: docUrl,
      index_url: SecClient.filingIndexUrl(hit.cik, hit.accession),
      // Only keep the full parse for funds; operating-company filings are recorded to avoid refetching.
      parsed: f && fundId ? f : null,
      parse_error: 'error' in parsed ? parsed.error : null,
    });
    if (error) stats.errors.push(`${hit.accession}: ${error.message}`);
    else if ('filing' in parsed) stats.filings_parsed++;
  }

  if (opts.mode === 'hourly') await enrichFundHistory(db, sec, [...newPrograms.values()].slice(0, 25), stats, opts.deadline);
}

type ProgramRef = { programKey: string; familyName: string; managerFirm: string | null; managers: string[]; firstFiledOn: string };

const quoted = (s: string) => `"${s.replace(/"/g, '').trim()}"`;

/**
 * Fund progression. Counts earlier Form D funds (other issuers, filed before this program's first filing,
 * ignoring single-deal SPVs) that share the program's family name, its manager entity (so a new strategy from an
 * established house, e.g. "PIMCO White River Fund", is not a first fund) or one of its named people, using both our
 * own table and EDGAR full-text search back to 2001. A program with none keeps or gains the
 * 'possible_first_fund' tag; one with prior funds loses it.
 */
async function enrichFundHistory(db: SupabaseClient, sec: SecClient, programs: ProgramRef[], stats: RunStats, deadline?: number) {
  for (const p of programs) {
    if (deadline && Date.now() > deadline) {
      stats.backlog += 1;
      continue;
    }
    try {
      const { data: rows, error } = await db.from('fund_radar_funds').select('id, cik, tags').eq('program_key', p.programKey);
      if (error) throw error;
      const own = new Set((rows ?? []).map((r) => r.cik));
      const prior = new Set<string>();

      const people = p.managers.filter((m) => m.split(' ').length >= 2).slice(0, 6);
      if (people.length) {
        const { data: shared } = await db
          .from('fund_radar_funds')
          .select('cik, name, first_filed_on')
          .overlaps('managers', people)
          .neq('program_key', p.programKey)
          .lt('first_filed_on', p.firstFiledOn)
          .limit(50);
        shared?.forEach((r) => !looksLikeSpvName(r.name) && prior.add(r.cik));
      }
      const firm = p.managerFirm && normalizeKey(p.managerFirm).length >= 3 ? p.managerFirm : null;
      if (firm && !prior.size) {
        const { data: sameFirm } = await db
          .from('fund_radar_funds')
          .select('cik, name')
          .eq('manager_firm', firm)
          .neq('program_key', p.programKey)
          .lt('first_filed_on', p.firstFiledOn)
          .limit(50);
        sameFirm?.forEach((r) => !looksLikeSpvName(r.name) && prior.add(r.cik));
      }

      const queries = [
        ...(normalizeKey(p.familyName).length >= 3 ? [quoted(p.familyName)] : []),
        ...(firm && normalizeKey(firm) !== normalizeKey(p.familyName) ? [quoted(firm)] : []),
        ...people.slice(0, 2).map(quoted),
      ];
      for (const q of queries) {
        if (prior.size) break; // one prior fund is enough to settle it
        const hits = await sec.searchFormD({ start: '2001-01-01', end: p.firstFiledOn, query: q, maxPages: 1 });
        hits
          .filter((h) => !own.has(h.cik) && h.fileDate < p.firstFiledOn && !looksLikeSpvName(h.displayName))
          .forEach((h) => prior.add(h.cik));
      }

      const first = prior.size === 0;
      for (const r of rows ?? []) {
        const tags: string[] = r.tags ?? [];
        const next = first ? [...new Set([...tags, 'possible_first_fund'])] : tags.filter((t) => t !== 'possible_first_fund');
        await db.from('fund_radar_funds').update({ prior_fund_count: prior.size, tags: next }).eq('id', r.id);
      }
    } catch (e) {
      stats.errors.push(`history ${p.programKey}: ${(e as Error).message}`);
    }
  }
}

/** reclassify mode: apply the current rules to funds already stored, from their latest parsed filing. */
async function reclassifyStored(db: SupabaseClient, opts: RunOptions, stats: RunStats): Promise<string | null> {
  let q = db.from('fund_radar_funds').select('id, latest_accession, tags, prior_fund_count').order('id').limit(opts.maxFilings);
  if (opts.after) q = q.gt('id', opts.after);
  const { data: funds, error } = await q;
  if (error) throw error;
  if (!funds?.length) return null;
  stats.filings_discovered = funds.length;
  const { data: docs, error: docErr } = await db
    .from('fund_radar_filings')
    .select('accession, parsed')
    .in('accession', funds.map((f) => f.latest_accession).filter(Boolean));
  if (docErr) throw docErr;
  const parsedBy = new Map((docs ?? []).map((d) => [d.accession, d.parsed as FormDFiling | null]));
  for (const [i, fund] of funds.entries()) {
    // Out of time: resume after the last fund finished (at least one is always done, so paging moves on).
    if (i > 0 && opts.deadline && Date.now() > opts.deadline) return funds[i - 1].id;
    const f = parsedBy.get(fund.latest_accession);
    if (!f) continue;
    const c = classify(f);
    // Keep a settled history verdict; otherwise take the rules' hint.
    const tags = c.tags.filter((t) => t !== 'possible_first_fund');
    const first = fund.prior_fund_count === null ? c.tags.includes('possible_first_fund') : fund.prior_fund_count === 0;
    if (first && c.isTracked && !isSpvOrWrapper(c.tags)) tags.push('possible_first_fund');
    const { error: updErr } = await db
      .from('fund_radar_funds')
      .update({
        strategy: c.strategy,
        is_tracked: c.isTracked,
        exclusion_reason: c.exclusionReason,
        vehicle_role: c.vehicleRole,
        family_name: c.familyName,
        fund_number: c.fundNumber,
        program_key: c.programKey,
        manager_firm: c.managerFirm,
        managers: c.managers,
        priority: c.priority,
        tags,
      })
      .eq('id', fund.id);
    if (updErr) stats.errors.push(`reclassify ${fund.id}: ${updErr.message}`);
    else stats.filings_parsed++;
  }
  return funds.length === opts.maxFilings ? funds[funds.length - 1].id : null;
}

/** enrich mode: run the history check over new raises that haven't had one yet (e.g. after a backfill). */
async function enrichPending(db: SupabaseClient, sec: SecClient, opts: RunOptions, stats: RunStats) {
  const { data, error } = await db
    .from('fund_radar_funds')
    .select('program_key, family_name, manager_firm, managers, first_filed_on, tags')
    .eq('is_tracked', true)
    .eq('is_new_raise', true)
    .is('prior_fund_count', null)
    .not('tags', 'cs', '{notable_spv}')
    .not('tags', 'cs', '{access_wrapper}')
    .gte('first_filed_on', opts.start ?? '2000-01-01')
    .order('first_filed_on', { ascending: false })
    .limit(opts.maxFilings * 4);
  if (error) throw error;
  const programs = new Map<string, ProgramRef>();
  for (const r of data ?? []) {
    if (isSpvOrWrapper(r.tags ?? [])) continue;
    const cur = programs.get(r.program_key);
    if (cur) {
      cur.managers = [...new Set([...cur.managers, ...(r.managers ?? [])])];
      if (r.first_filed_on < cur.firstFiledOn) cur.firstFiledOn = r.first_filed_on;
    } else {
      programs.set(r.program_key, {
        programKey: r.program_key,
        familyName: r.family_name,
        managerFirm: r.manager_firm,
        managers: r.managers ?? [],
        firstFiledOn: r.first_filed_on,
      });
    }
  }
  const batch = [...programs.values()].slice(0, opts.maxFilings);
  stats.filings_discovered = programs.size;
  await enrichFundHistory(db, sec, batch, stats, opts.deadline);
  stats.filings_parsed = batch.length - stats.backlog;
  if (programs.size > batch.length) stats.backlog += programs.size - batch.length;
}

async function ingestNews(db: SupabaseClient, stats: RunStats) {
  const items: NewsItem[] = [];
  // Sources are independent hosts, so fetch them together; each has its own timeout.
  await Promise.all(
    NEWS_SOURCES.map(async (src) => {
      try {
        const res = await fetch(src.url, {
          headers: { 'User-Agent': 'PierFundRadar/1.0 (+internal research)' },
          signal: AbortSignal.timeout(15_000),
        });
        const body = await res.text();
        if (!res.ok) throw new Error(`${res.status}`);
        items.push(...(src.kind === 'gdelt' ? parseGdelt(body, src) : parseRss(body, src)));
      } catch (e) {
        // One news site being down or rate-limiting is routine; it shouldn't mark the run partial.
        stats.warnings.push(`news ${src.id}: ${(e as Error).message}`);
      }
    }),
  );
  if (!items.length) return;

  const { data: fams } = await db
    .from('fund_radar_funds')
    .select('id, family_name, manager_firm')
    .eq('is_tracked', true)
    .order('latest_filed_on', { ascending: false })
    .limit(5000);
  const families = (fams ?? []).flatMap((f) =>
    [f.family_name, f.manager_firm].filter(Boolean).map((n: string) => ({ key: normalizeKey(n), id: f.id as string })),
  );

  const unique = [...new Map(items.map((i) => [i.url, i])).values()];
  for (const part of chunk(unique, 100)) {
    const { data, error } = await db
      .from('fund_radar_news')
      .upsert(
        part.map((i) => ({
          url: i.url,
          title: i.title,
          source: i.source,
          source_id: i.sourceId,
          published_at: i.publishedAt,
          summary: i.summary,
          amount_usd: i.amountUsd,
          amount_text: i.amountText,
          event_type: i.eventType,
          fund_id: matchFamily(i.title, families),
        })),
        { onConflict: 'url', ignoreDuplicates: true },
      )
      .select('id');
    if (error) stats.errors.push(`news insert: ${error.message}`);
    else stats.news_new += data?.length ?? 0;
  }
}

async function sendAlerts(db: SupabaseClient, opts: RunOptions, stats: RunStats, env: AlertEnv) {
  const since = daysAgo(7);
  const { data: funds, error } = await db
    .from('fund_radar_funds')
    .select('id, cik, program_key, name, strategy, vehicle_role, offering_amount, offering_indefinite, amount_sold, city, state_or_country, state_or_country_description, manager_firm, managers, first_filed_on, priority, tags')
    .is('alerted_at', null)
    .eq('is_tracked', true)
    .eq('is_new_raise', true)
    .gte('first_filed_on', since)
    .order('priority', { ascending: false });
  if (error) throw error;

  const { data: news } = await db
    .from('fund_radar_news')
    .select('id, title, url, source, amount_text, fund_id, published_at')
    .is('alerted_at', null)
    .gte('created_at', new Date(Date.now() - 48 * 3_600_000).toISOString())
    .order('published_at', { ascending: false })
    .limit(30);

  // One alert per fund program: the main vehicle, with sizes summed across parallel vehicles.
  const programs = new Map<string, AlertFund & { ids: string[] }>();
  for (const f of funds ?? []) {
    const cur = programs.get(f.program_key);
    if (!cur) {
      programs.set(f.program_key, {
        ids: [f.id],
        programKey: f.program_key,
        name: f.name,
        strategy: f.strategy,
        offeringAmount: f.offering_indefinite ? null : f.offering_amount,
        offeringIndefinite: f.offering_indefinite,
        amountSold: f.amount_sold,
        city: f.city,
        state: f.state_or_country,
        stateDescription: f.state_or_country_description,
        managerFirm: f.manager_firm,
        managers: f.managers ?? [],
        vehicleCount: 1,
        filedOn: f.first_filed_on,
        priority: f.priority,
        tags: f.tags ?? [],
        secUrl: SecClient.issuerFilingsUrl(f.cik),
      });
    } else {
      cur.ids.push(f.id);
      cur.vehicleCount++;
      if (!f.offering_indefinite && f.offering_amount) cur.offeringAmount = (cur.offeringAmount ?? 0) + Number(f.offering_amount);
      if (f.amount_sold) cur.amountSold = (cur.amountSold ?? 0) + Number(f.amount_sold);
      if (f.vehicle_role === 'main') {
        cur.name = f.name;
        cur.secUrl = SecClient.issuerFilingsUrl(f.cik);
      }
      cur.managers = [...new Set([...cur.managers, ...(f.managers ?? [])])];
    }
  }
  const fundAlerts = [...programs.values()].sort((a, b) => b.priority - a.priority);
  const nameById = new Map((funds ?? []).map((f) => [f.id, f.name]));
  const newsAlerts: AlertNews[] = (news ?? []).map((n) => ({
    title: n.title,
    url: n.url,
    source: n.source,
    amountText: n.amount_text,
    fundName: n.fund_id ? nameById.get(n.fund_id) ?? null : null,
  }));

  const now = new Date().toISOString();
  const fundIds = fundAlerts.flatMap((f) => f.ids);
  const newsIds = (news ?? []).map((n) => n.id);
  // Only hourly runs deliver. Backfills never touch alert state (their own inserts are pre-marked as alerted);
  // an explicit skipAlerts marks everything pending as handled without pinging anyone.
  if (opts.mode !== 'hourly') return;
  if (!opts.skipAlerts) {
    const result = await deliver(fundAlerts, newsAlerts, env);
    if (result.error) {
      stats.errors.push(`alert ${result.channel}: ${result.error}`);
      return; // keep items un-alerted so the next run retries delivery
    }
    // No channel configured yet: keep items pending so they are delivered once one is set up.
    if (result.channel === 'none') return;
    if (result.sent) stats.alerts_sent = fundAlerts.length + newsAlerts.length;
  }
  for (const part of chunk(fundIds, 200)) await db.from('fund_radar_funds').update({ alerted_at: now }).in('id', part);
  for (const part of chunk(newsIds, 200)) await db.from('fund_radar_news').update({ alerted_at: now }).in('id', part);
}

export type AlertEnv = { slackWebhookUrl?: string | null; uiUrl?: string | null };

export async function run(db: SupabaseClient, sec: SecClient, opts: RunOptions, alertEnv: AlertEnv = {}) {
  const stats: RunStats = {
    filings_discovered: 0,
    filings_new: 0,
    filings_parsed: 0,
    funds_new: 0,
    tracked_new: 0,
    news_new: 0,
    alerts_sent: 0,
    backlog: 0,
    errors: [],
    warnings: [],
  };
  // A run killed by the platform (wall-clock limit) never records its end; close those out so status is honest.
  await db
    .from('fund_radar_runs')
    .update({ status: 'error', error: 'Run was stopped before it finished (platform time limit)', finished_at: new Date().toISOString() })
    .eq('status', 'running')
    .lt('started_at', new Date(Date.now() - 10 * 60_000).toISOString());
  const { data: runRow } = await db
    .from('fund_radar_runs')
    .insert({ trigger: opts.mode, window_start: opts.start ?? null, window_end: opts.end ?? null })
    .select('id')
    .single();

  let status: 'ok' | 'partial' | 'error' = 'ok';
  let fatal: string | null = null;
  let next: string | null = null;
  try {
    if (opts.mode === 'reclassify') {
      next = await reclassifyStored(db, opts, stats);
    } else if (opts.mode === 'enrich') {
      await enrichPending(db, sec, opts, stats);
    } else {
      const hits = await discover(db, sec, opts);
      stats.filings_discovered = hits.length;
      const fresh = await unseen(db, hits);
      stats.filings_new = fresh.length;
      await ingestFilings(db, sec, fresh, opts, stats);
      if (!opts.skipNews && opts.mode === 'hourly') await ingestNews(db, stats);
      await sendAlerts(db, opts, stats, alertEnv);
    }
    if (stats.errors.length) status = 'partial';
  } catch (e) {
    status = 'error';
    fatal = (e as Error)?.message ?? String(e);
  }

  if (runRow?.id) {
    const { errors, warnings, ...counts } = stats;
    await db
      .from('fund_radar_runs')
      .update({
        ...counts,
        status,
        error: fatal,
        finished_at: new Date().toISOString(),
        details: { errors: errors.slice(0, 50), warnings: warnings.slice(0, 50) },
      })
      .eq('id', runRow.id);
  }
  return { status, error: fatal, ...stats, next };
}

