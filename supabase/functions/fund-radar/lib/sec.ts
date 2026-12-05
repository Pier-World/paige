// Minimal SEC EDGAR client that follows the fair-access policy
// (https://www.sec.gov/os/accessing-edgar-data): a declared User-Agent with a contact address,
// well under 10 requests/second, and backoff on 429/503.

export type EdgarHit = {
  accession: string; // 0001234567-26-000001
  cik: string; // zero-padded filer CIK
  form: string; // D | D/A
  fileDate: string; // YYYY-MM-DD
  displayName: string;
  bizLocation: string | null;
};

export class SecClient {
  private gate: Promise<void> = Promise.resolve();
  constructor(
    private userAgent: string,
    private minIntervalMs = 200, // 5 req/s: well under SEC's 10/s, leaves room for overlapping runs
    private fetchImpl: typeof fetch = fetch,
    private timeoutMs = 20_000, // a stalled connection must not eat the whole run
  ) {
    if (!/@/.test(userAgent)) {
      throw new Error('SEC_USER_AGENT must include a contact email, e.g. "Pier Fund Radar ops@example.com"');
    }
  }

  /** Serialises request starts at least minIntervalMs apart, even when callers run concurrently. */
  private throttle(): Promise<void> {
    const slot = this.gate;
    this.gate = slot.then(() => new Promise((r) => setTimeout(r, this.minIntervalMs)));
    return slot;
  }

  async get(url: string, accept = '*/*'): Promise<string> {
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.throttle();
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          headers: { 'User-Agent': this.userAgent, 'Accept-Encoding': 'gzip, deflate', Accept: accept },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        if (attempt === 3) throw new Error(`SEC request failed for ${url}: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      if (res.ok) return await res.text();
      await res.body?.cancel();
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      throw new Error(`SEC ${res.status} for ${url}`);
    }
    throw new Error(`SEC kept rate-limiting ${url}`);
  }

  /**
   * Lists Form D / D/A filings via EDGAR full-text search, newest first.
   * `query` narrows results (e.g. '"Pooled Investment Fund"' for backfills); hourly runs pass none so
   * nothing is missed and classification happens on our side.
   */
  async searchFormD(opts: { start: string; end: string; query?: string; maxPages?: number }): Promise<EdgarHit[]> {
    const out = new Map<string, EdgarHit>();
    const maxPages = opts.maxPages ?? 50;
    for (let page = 0; page < maxPages; page++) {
      // EFTS filters on root form: `forms=D` returns originals and D/A amendments alike, while
      // `forms=D,D/A` (checked Dec 2026) silently drops most original filings.
      const params = new URLSearchParams({
        forms: 'D',
        dateRange: 'custom',
        startdt: opts.start,
        enddt: opts.end,
        from: String(page * 100),
      });
      if (opts.query) params.set('q', opts.query);
      const body = JSON.parse(await this.get(`https://efts.sec.gov/LATEST/search-index?${params}`, 'application/json'));
      const hits = body?.hits?.hits ?? [];
      for (const h of hits) {
        const s = h._source ?? {};
        const accession: string = s.adsh ?? String(h._id).split(':')[0];
        if (!accession || out.has(accession)) continue;
        out.set(accession, {
          accession,
          cik: String(s.ciks?.[0] ?? '').padStart(10, '0'),
          form: s.form ?? s.file_type ?? 'D',
          fileDate: s.file_date,
          displayName: String(s.display_names?.[0] ?? '').replace(/\s*\(CIK \d+\)\s*$/, ''),
          bizLocation: s.biz_locations?.[0] ?? null,
        });
      }
      const total = body?.hits?.total?.value ?? 0;
      if (hits.length < 100 || (page + 1) * 100 >= Math.min(total, 10_000)) break;
    }
    return [...out.values()];
  }

  /** EDGAR "latest filings" Atom feed: real-time, catches filings before the search index updates. */
  async latestFormD(count = 100): Promise<EdgarHit[]> {
    const hits: EdgarHit[] = [];
    for (const form of ['D', 'D/A']) {
      const xml = await this.get(
        `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=${encodeURIComponent(form)}&company=&dateb=&owner=include&start=0&count=${count}&output=atom`,
        'application/atom+xml',
      );
      for (const entry of xml.split('<entry>').slice(1)) {
        const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
        const m = title.match(/^(D(?:\/A)?) - (.*) \((\d{10})\) \((Filer|Issuer|Subject)\)/);
        const acc = entry.match(/accession-number=(\d{10}-\d{2}-\d{6})/)?.[1] ?? entry.match(/(\d{10}-\d{2}-\d{6})/)?.[1];
        const updated = entry.match(/<updated>([^<]+)<\/updated>/)?.[1] ?? '';
        if (!m || !acc || m[1] !== form) continue;
        hits.push({
          accession: acc,
          cik: m[3],
          form: m[1],
          fileDate: updated.slice(0, 10),
          displayName: decodeEntities(m[2]),
          bizLocation: null,
        });
      }
    }
    return hits;
  }

  static primaryDocUrl(cik: string, accession: string) {
    return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, '')}/primary_doc.xml`;
  }

  static filingIndexUrl(cik: string, accession: string) {
    return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, '')}/${accession}-index.htm`;
  }

  static issuerFilingsUrl(cik: string) {
    return `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=D&dateb=&owner=include&count=40`;
  }
}

export const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)));
