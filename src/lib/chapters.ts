/**
 * Pier city chapters. Single source of truth for anywhere a member picks cities
 * (event preferences today). Order is the display order in "See all chapters".
 *
 * `featured` chapters show as quick picks; the rest live behind "See all chapters".
 * `aliases` let older saved values ("NYC", "SF") resolve to the canonical name.
 */
export type Chapter = {
  name: string;
  region: 'North America' | 'Europe' | 'Asia';
  featured?: boolean;
  aliases?: readonly string[];
};

export const CHAPTERS: readonly Chapter[] = [
  { name: 'New York City', region: 'North America', featured: true, aliases: ['NYC', 'New York', 'NY', 'Manhattan'] },
  { name: 'San Francisco', region: 'North America', featured: true, aliases: ['SF', 'Bay Area', 'San Francisco Bay Area'] },
  { name: 'Miami', region: 'North America', featured: true, aliases: ['Miami Beach'] },
  { name: 'Los Angeles', region: 'North America', featured: true, aliases: ['LA', 'L.A.'] },
  { name: 'Austin', region: 'North America', featured: true, aliases: ['ATX'] },
  { name: 'London', region: 'Europe', featured: true },
  { name: 'Canada', region: 'North America', aliases: ['Toronto', 'Vancouver', 'Montreal'] },
  { name: 'Finland', region: 'Europe', aliases: ['Helsinki'] },
  { name: 'Boston', region: 'North America' },
  { name: 'Japan', region: 'Asia', aliases: ['Tokyo'] },
  { name: 'South Korea', region: 'Asia', aliases: ['Korea', 'Seoul'] },
  { name: 'Mexico', region: 'North America', aliases: ['Mexico City', 'CDMX'] },
  { name: 'Madrid', region: 'Europe' },
  { name: 'New Jersey', region: 'North America', aliases: ['NJ', 'Jersey City', 'Hoboken'] },
  { name: 'Washington, D.C.', region: 'North America', aliases: ['DC', 'D.C.', 'Washington DC', 'Washington'] },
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
