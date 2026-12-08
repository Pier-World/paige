/**
 * Pier city chapters. Single source of truth for anywhere a member picks cities
 * (event preferences today). Order is the display order in "See all chapters".
 *
 * `featured` chapters show as quick picks; the rest live behind "See all chapters".
 * `aliases` let older saved values ("NYC", "SF") resolve to the canonical name.
 */
export type Chapter = {
  name: string;
  region: 'North America' | 'Europe' | 'Middle East';
  featured?: boolean;
  aliases?: readonly string[];
};

export const CHAPTERS: readonly Chapter[] = [
  { name: 'New York', region: 'North America', featured: true, aliases: ['NYC', 'New York City', 'NY', 'Manhattan'] },
  { name: 'San Francisco', region: 'North America', featured: true, aliases: ['SF', 'Bay Area', 'San Francisco Bay Area'] },
  { name: 'Los Angeles', region: 'North America', featured: true, aliases: ['LA', 'L.A.'] },
  { name: 'Miami', region: 'North America', featured: true, aliases: ['Miami Beach'] },
  { name: 'Austin', region: 'North America', featured: true, aliases: ['ATX'] },
  { name: 'London', region: 'Europe', featured: true },
  { name: 'Chicago', region: 'North America' },
  { name: 'Boston', region: 'North America' },
  { name: 'Washington, D.C.', region: 'North America', aliases: ['DC', 'D.C.', 'Washington DC', 'Washington'] },
  { name: 'Nashville', region: 'North America' },
  { name: 'Hamptons', region: 'North America', aliases: ['The Hamptons'] },
  { name: 'Toronto', region: 'North America' },
  { name: 'Dublin', region: 'Europe' },
  { name: 'Amsterdam', region: 'Europe' },
  { name: 'Dubai', region: 'Middle East' },
];

export const CHAPTER_NAMES: readonly string[] = CHAPTERS.map((chapter) => chapter.name);

export const FEATURED_CHAPTER_NAMES: readonly string[] = CHAPTERS.filter((c) => c.featured).map(
  (chapter) => chapter.name
);

function key(value: string) {
  return value.trim().toLowerCase().replace(/[.\s]+/g, ' ').trim();
}

const LOOKUP = new Map<string, string>();
for (const chapter of CHAPTERS) {
  LOOKUP.set(key(chapter.name), chapter.name);
  for (const alias of chapter.aliases ?? []) LOOKUP.set(key(alias), chapter.name);
}

/** Canonical chapter name for a saved or typed city, or null when it is not a chapter. */
export function chapterFor(value: string): string | null {
  return LOOKUP.get(key(value)) ?? null;
}
