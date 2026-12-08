// Parser for SEC Form D / D/A primary documents (primary_doc.xml).
// Schema reference: https://www.sec.gov/info/edgar/specifications/form-d-xml-tech-specs
import { XMLParser } from 'npm:fast-xml-parser@4.5.0';

export type RelatedPerson = {
  name: string;
  firstName: string | null;
  lastName: string | null;
  isEntity: boolean;
  relationships: string[];
  clarification: string | null;
  city: string | null;
  state: string | null;
};

export type SalesRecipient = {
  name: string;
  crd: string | null;
  broker: string | null;
  states: string[];
};

export type FormDFiling = {
  submissionType: string; // "D" | "D/A"
  isAmendment: boolean;
  previousAccession: string | null;
  cik: string;
  entityName: string;
  entityType: string | null;
  jurisdiction: string | null;
  yearOfInc: string | null;
  yearOfIncBucket: string | null; // withinFiveYears | overFiveYears | yetToBeFormed
  previousNames: string[];
  street: string | null;
  city: string | null;
  stateOrCountry: string | null;
  stateOrCountryDescription: string | null;
  zip: string | null;
  phone: string | null;
  industryGroup: string | null;
  investmentFundType: string | null;
  is40Act: boolean | null;
  aggregateNavRange: string | null;
  exemptions: string[];
  dateOfFirstSale: string | null;
  firstSaleYetToOccur: boolean;
  moreThanOneYear: boolean | null;
  securities: string[];
  minimumInvestment: number | null;
  offeringAmount: number | null;
  offeringIndefinite: boolean;
  amountSold: number | null;
  amountRemaining: number | null;
  hasNonAccredited: boolean | null;
  nonAccreditedCount: number | null;
  totalInvestors: number | null;
  salesCommissions: number | null;
  findersFees: number | null;
  relatedPersons: RelatedPerson[];
  salesRecipients: SalesRecipient[];
  signers: { name: string; title: string | null; date: string | null }[];
  otherIssuers: string[];
};

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false, // keep CIKs, zip codes and amounts as strings; we coerce explicitly
  trimValues: true,
  removeNSPrefix: true,
  isArray: (tagName) =>
    [
      'relatedPersonInfo',
      'relationship',
      'recipient',
      'state',
      'item',
      'signature',
      'issuer',
      'value',
      'description',
    ].includes(tagName),
});

// deno-lint-ignore no-explicit-any
type Node = any;

const str = (v: Node): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v === 'object') return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

const asArray = <T = Node>(v: Node): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

const bool = (v: Node): boolean | null => {
  const s = str(v)?.toLowerCase();
  if (s === 'true' || s === 'y' || s === 'yes') return true;
  if (s === 'false' || s === 'n' || s === 'no') return false;
  return null;
};

export const toNumber = (v: Node): number | null => {
  const s = str(v);
  if (!s) return null;
  const n = Number(s.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s\-'.(/&])([a-z])/g, (_m, p, c) => p + c.toUpperCase());

/** EDGAR often stores names in ALL CAPS; normalise only when the whole string is upper-case. */
export const tidyName = (s: string | null): string | null => {
  if (!s) return s;
  const clean = s.replace(/\s+/g, ' ').trim();
  if (clean !== clean.toUpperCase() || !/[A-Z]/.test(clean)) return clean;
  return titleCase(clean)
    .replace(/\b(Llc|Lp|Llp|Ltd|Gp|Lllp|Plc|Usa|Us|Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Scsp|Sca|Spv|Ai|Vc|Pe)\b/g, (m) =>
      m.toUpperCase(),
    )
    .replace(/\bL\.p\./g, 'L.P.')
    // Short all-consonant tokens are acronyms ("Kc", "Rnf", "Bsc").
    .replace(/\b([B-DF-HJ-NP-TV-Z][bcdfghjklmnpqrstvwxz]{1,3})\b/g, (m) => (/^(Ng|Mc|St|Dr|Mr|Ms|Jr|Sr)$/.test(m) ? m : m.toUpperCase()));
};

const NA = /^(n\/?a|none|null|not applicable|[-_.*\s]+)$/i;
const ENTITY_SUFFIX = /\b(llc|l\.l\.c|lp|l\.p|ltd|limited|inc|corp|corporation|company|gmbh|plc|trust|partners|management|capital|advisors|group)\b\.?,?$/i;

function parseRelatedPerson(p: Node): RelatedPerson {
  const n = p?.relatedPersonName ?? {};
  const first = str(n.firstName);
  const middle = str(n.middleName);
  const last = str(n.lastName);
  const firstReal = first && !NA.test(first) ? first : null;
  const isEntity = !firstReal || ENTITY_SUFFIX.test(last ?? '');
  // Entities (GPs, managers) are filed with a placeholder first name and the entity name as last name.
  // Some filers split an entity name across first/last ("Lotus" + "Capital Group, LLC"), so keep a real first name.
  const name = [firstReal, middle && !NA.test(middle) ? middle : null, last]
    .filter(Boolean)
    .join(' ')
    .trim();
  const addr = p?.relatedPersonAddress ?? {};
  return {
    name: tidyName(name) ?? '',
    firstName: isEntity ? null : tidyName(firstReal),
    lastName: tidyName(last),
    isEntity,
    relationships: asArray(p?.relatedPersonRelationshipList?.relationship).map((r) => String(r)),
    clarification: str(p?.relationshipClarification),
    city: tidyName(str(addr.city)),
    state: str(addr.stateOrCountry),
  };
}

export function parseFormD(xml: string): FormDFiling {
  const doc = parser.parse(xml);
  const root: Node = doc.edgarSubmission;
  if (!root) throw new Error('Not a Form D document: missing <edgarSubmission>');

  const issuer: Node = root.primaryIssuer ?? {};
  const addr: Node = issuer.issuerAddress ?? {};
  const off: Node = root.offeringData ?? {};
  const ig: Node = off.industryGroup ?? {};
  const fundInfo: Node = ig.investmentFundInfo ?? {};
  const filingType: Node = off.typeOfFiling ?? {};
  const firstSale: Node = filingType.dateOfFirstSale ?? {};
  const amounts: Node = off.offeringSalesAmounts ?? {};
  const investors: Node = off.investors ?? {};
  const fees: Node = off.salesCommissionsFindersFees ?? {};
  const yoi: Node = issuer.yearOfInc ?? {};
  const submissionType = str(root.submissionType) ?? 'D';
  const sec: Node = off.typesOfSecuritiesOffered ?? {};

  const offeringRaw = str(amounts.totalOfferingAmount);
  const remainingRaw = str(amounts.totalRemaining);
  const yoiBucket = ['withinFiveYears', 'overFiveYears', 'yetToBeFormed'].find((k) => bool(yoi[k]) === true) ?? null;

  const previousNames = [
    ...asArray(issuer.issuerPreviousNameList?.value),
    ...asArray(issuer.edgarPreviousNameList?.value),
  ]
    .map((v) => str(v))
    .filter((v): v is string => !!v && !NA.test(v));

  return {
    submissionType,
    isAmendment: bool(filingType.newOrAmendment?.isAmendment) ?? submissionType.toUpperCase() === 'D/A',
    previousAccession: str(filingType.newOrAmendment?.previousAccessionNumber),
    cik: (str(issuer.cik) ?? '').padStart(10, '0'),
    entityName: tidyName(str(issuer.entityName)) ?? '',
    entityType: str(issuer.entityType) === 'Other' ? str(issuer.entityTypeOtherDesc) ?? 'Other' : str(issuer.entityType),
    jurisdiction: tidyName(str(issuer.jurisdictionOfInc)),
    yearOfInc: str(asArray(yoi.value)[0]),
    yearOfIncBucket: yoiBucket,
    previousNames: [...new Set(previousNames)],
    street: [str(addr.street1), str(addr.street2)].filter(Boolean).join(', ') || null,
    city: tidyName(str(addr.city)),
    stateOrCountry: str(addr.stateOrCountry),
    stateOrCountryDescription: tidyName(str(addr.stateOrCountryDescription)),
    zip: str(addr.zipCode),
    phone: str(issuer.issuerPhoneNumber),
    industryGroup: str(ig.industryGroupType),
    investmentFundType: str(fundInfo.investmentFundType),
    is40Act: bool(fundInfo.is40Act),
    aggregateNavRange: str(off.issuerSize?.aggregateNetAssetValueRange) ?? str(off.issuerSize?.revenueRange),
    exemptions: asArray(off.federalExemptionsExclusions?.item).map((v) => String(v)),
    dateOfFirstSale: str(asArray(firstSale.value)[0]),
    firstSaleYetToOccur: bool(firstSale.yetToOccur) === true,
    moreThanOneYear: bool(off.durationOfOffering?.moreThanOneYear),
    securities: Object.entries(sec)
      .filter(([k, v]) => k.startsWith('is') && bool(v) === true)
      .map(([k]) => k.replace(/^is/, '').replace(/Type$/, '')),
    minimumInvestment: toNumber(off.minimumInvestmentAccepted),
    offeringAmount: toNumber(offeringRaw),
    offeringIndefinite: /indefinite/i.test(offeringRaw ?? ''),
    amountSold: toNumber(amounts.totalAmountSold),
    amountRemaining: toNumber(remainingRaw),
    hasNonAccredited: bool(investors.hasNonAccreditedInvestors),
    nonAccreditedCount: toNumber(investors.numberNonAccreditedInvestors),
    totalInvestors: toNumber(investors.totalNumberAlreadyInvested),
    salesCommissions: toNumber(fees.salesCommissions?.dollarAmount),
    findersFees: toNumber(fees.findersFees?.dollarAmount),
    relatedPersons: asArray(root.relatedPersonsList?.relatedPersonInfo).map(parseRelatedPerson).filter((p) => p.name),
    salesRecipients: asArray(off.salesCompensationList?.recipient)
      .map((r: Node) => ({
        name: tidyName(str(r.recipientName)) ?? '',
        crd: str(r.recipientCRDNumber),
        broker: tidyName(str(r.associatedBDName)),
        states: asArray(r.statesOfSolicitationList?.state).map((s) => String(s)),
      }))
      .filter((r) => r.name && !NA.test(r.name)),
    signers: asArray(off.signatureBlock?.signature).map((s: Node) => ({
      name: tidyName(str(s.nameOfSigner)) ?? '',
      title: str(s.signatureTitle),
      date: str(s.signatureDate),
    })),
    otherIssuers: asArray(root.issuerList?.issuer)
      .map((i: Node) => tidyName(str(i.entityName)))
      .filter((v): v is string => !!v),
  };
}
