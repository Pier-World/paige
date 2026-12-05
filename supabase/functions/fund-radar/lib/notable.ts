// Well-known late-stage private companies. A single-deal SPV is normally set aside, but one whose name says it
// invests in a company on this list is tracked (and alerted) as an SPV into that company.
//
// Form D does not name an SPV's portfolio company, so this only works when the sponsor puts the company in the
// vehicle's name ("Series Anthropic", "HII Kalshi-06", "Openai SPV"). Coded names such as "AM-0901 Fund I" can't be
// matched. Keep the list to private companies: drop one once it lists publicly.
//
// `match` is a regex source checked case-insensitively against the vehicle's current and previous names, with word
// boundaries added. Names that are also everyday words or common fund names are qualified (e.g. "Harvey AI", not "Harvey").

export type NotableCompany = { name: string; match: string };

export const NOTABLE_COMPANIES: NotableCompany[] = [
  // AI labs and AI applications
  { name: 'Anthropic', match: 'anthropic' },
  { name: 'OpenAI', match: 'open ?ai' },
  { name: 'xAI', match: 'xai|x\\.ai' },
  { name: 'Safe Superintelligence', match: 'safe superintelligence|ssi' },
  { name: 'Thinking Machines', match: 'thinking machines' },
  { name: 'Mistral', match: 'mistral(?: ai)?' },
  { name: 'Cohere', match: 'cohere' },
  { name: 'Perplexity', match: 'perplexity' },
  { name: 'Cognition', match: 'cognition(?: ai| labs)?' },
  { name: 'Cursor (Anysphere)', match: 'anysphere|cursor' },
  { name: 'Scale AI', match: 'scale ai' },
  { name: 'Mercor', match: 'mercor' },
  { name: 'Harvey', match: 'harvey ai' },
  { name: 'Glean', match: 'glean' },
  { name: 'Sierra', match: 'sierra (?:ai|technologies)' },
  { name: 'Decagon', match: 'decagon' },
  { name: 'Abridge', match: 'abridge' },
  { name: 'OpenEvidence', match: 'open ?evidence' },
  { name: 'ElevenLabs', match: 'eleven ?labs' },
  { name: 'Runway', match: 'runway ?ml|runway ai' },
  { name: 'Character.AI', match: 'character\\.?ai' },
  { name: 'Hugging Face', match: 'hugging ?face' },
  { name: 'Lovable', match: 'lovable' },
  { name: 'Replit', match: 'replit' },
  { name: 'Reflection AI', match: 'reflection ai' },
  { name: 'World Labs', match: 'world labs' },
  { name: 'Periodic Labs', match: 'periodic labs' },
  // AI infrastructure and robotics
  { name: 'Databricks', match: 'databricks' },
  { name: 'Crusoe', match: 'crusoe' },
  { name: 'Lambda', match: 'lambda labs|lambda (?:inc|cloud)' },
  { name: 'Groq', match: 'groq' },
  { name: 'Cerebras', match: 'cerebras' },
  { name: 'Figure', match: 'figure(?: ai)?' },
  { name: 'Physical Intelligence', match: 'physical intelligence' },
  { name: 'Skild AI', match: 'skild' },
  { name: 'Vercel', match: 'vercel' },
  { name: 'Supabase', match: 'supabase' },
  { name: 'Clay', match: 'clay labs|clay ai' },
  // Fintech and crypto
  { name: 'Stripe', match: 'stripe' },
  { name: 'Ramp', match: 'ramp' },
  { name: 'Brex', match: 'brex' },
  { name: 'Mercury', match: 'mercury (?:technologies|bank)' },
  { name: 'Plaid', match: 'plaid' },
  { name: 'Revolut', match: 'revolut' },
  { name: 'Rippling', match: 'rippling' },
  { name: 'Deel', match: 'deel' },
  { name: 'Gusto', match: 'gusto' },
  { name: 'Kraken', match: 'kraken|payward' },
  { name: 'Ripple', match: 'ripple' },
  { name: 'Polymarket', match: 'polymarket' },
  { name: 'Kalshi', match: 'kalshi' },
  // Defense, space and hard tech
  { name: 'SpaceX', match: 'spacex|space exploration technologies|starlink' },
  { name: 'Anduril', match: 'anduril' },
  { name: 'Shield AI', match: 'shield ai' },
  { name: 'Saronic', match: 'saronic' },
  { name: 'Helsing', match: 'helsing' },
  { name: 'Castelion', match: 'castelion' },
  { name: 'Chaos Industries', match: 'chaos industries' },
  { name: 'Hadrian', match: 'hadrian(?: automation)?' },
  { name: 'Varda', match: 'varda' },
  { name: 'Stoke Space', match: 'stoke(?: space)?' },
  { name: 'Relativity Space', match: 'relativity space' },
  { name: 'Zipline', match: 'zipline' },
  { name: 'Neuralink', match: 'neuralink' },
  { name: 'The Boring Company', match: 'boring company' },
  { name: 'Waymo', match: 'waymo' },
  { name: 'Flock Safety', match: 'flock safety' },
  // Consumer and software
  { name: 'Canva', match: 'canva' },
  { name: 'Notion', match: 'notion labs' },
  { name: 'Discord', match: 'discord' },
  { name: 'Epic Games', match: 'epic games' },
  { name: 'Airtable', match: 'airtable' },
  { name: 'Grammarly', match: 'grammarly|superhuman platform' },
  { name: 'Retool', match: 'retool' },
];

const COMPILED = NOTABLE_COMPANIES.map((c) => ({ name: c.name, re: new RegExp(`(?<![a-z0-9])(?:${c.match})(?![a-z0-9])`, 'i') }));

/** The notable company a vehicle's name points to, if any. The earliest mention in the name wins. */
export function notableCompanyIn(names: string[]): string | null {
  let best: { name: string; at: number } | null = null;
  for (const text of names) {
    for (const c of COMPILED) {
      const m = c.re.exec(text);
      if (m && (!best || m.index < best.at)) best = { name: c.name, at: m.index };
    }
    if (best) return best.name;
  }
  return null;
}
