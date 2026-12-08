// Classify historical Form D filings with the same rules Fund Radar uses, keep venture funds, one row per CIK.
import { classify } from '../../supabase/functions/fund-radar/lib/classify.ts';
const MONTHS: Record<string, string> = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
const isoDate = (s: string | null) => {
  if (!s) return null;
  const m = s.match(/^(\d{2})-([A-Z]{3})-(\d{4})/i);
  if (m) return `${m[3]}-${MONTHS[m[2].toUpperCase()]}-${m[1]}`;
  const n = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return n ? n[1] : null;
};
const text = await Deno.readTextFile(Deno.args[0]);
type Row = Record<string, unknown>;
const byCik = new Map<string, Row>();
let venture = 0;
for (const line of text.split('\n')) {
  if (!line) continue;
  const f = JSON.parse(line);
  f.signers = []; f.otherIssuers = [];
  const filed = isoDate(f.filedOn);
  let c;
  try { c = classify(f); } catch { continue; }
  if (c.strategy !== 'venture') continue;
  venture++;
  const prev = byCik.get(f.cik);
  const row: Row = prev ?? { cik: f.cik, first_filed_on: filed, filings: 0 };
  row.filings = (row.filings as number) + 1;
  if (filed && (!row.first_filed_on || filed < (row.first_filed_on as string))) row.first_filed_on = filed;
  if (!prev || (filed && filed >= ((row.latest_filed_on as string) ?? ''))) {
    Object.assign(row, {
      latest_filed_on: filed, name: f.entityName, family_name: c.familyName, fund_number: c.fundNumber, program_key: c.programKey,
      manager_firm: c.managerFirm, managers: c.managers, city: f.city, state_or_country: f.stateOrCountry,
      state_or_country_description: f.stateOrCountryDescription, form_d_fund_type: f.investmentFundType,
      offering_amount: f.offeringAmount, offering_indefinite: f.offeringIndefinite, amount_sold: f.amountSold,
      total_investors: f.totalInvestors, minimum_investment: f.minimumInvestment, date_of_first_sale: isoDate(f.dateOfFirstSale),
      is_tracked: c.isTracked, exclusion_reason: c.exclusionReason, vehicle_role: c.vehicleRole, tags: c.tags,
      year_of_inc: f.yearOfInc,
    });
  }
  byCik.set(f.cik, row);
}
const out = [...byCik.values()];
await Deno.writeTextFile(Deno.args[1], JSON.stringify(out));
const tracked = out.filter((r) => r.is_tracked);
const roles: Record<string, number> = {};
for (const r of tracked) roles[r.vehicle_role as string] = (roles[r.vehicle_role as string] ?? 0) + 1;
const excl: Record<string, number> = {};
for (const r of out.filter((r) => !r.is_tracked)) excl[String(r.exclusion_reason).slice(0, 40)] = (excl[String(r.exclusion_reason).slice(0, 40)] ?? 0) + 1;
console.log({ ventureFilings: venture, funds: out.length, tracked: tracked.length, programs: new Set(tracked.map((r) => r.program_key)).size, roles });
console.log(Object.entries(excl).sort((a, b) => b[1] - a[1]).slice(0, 10));
