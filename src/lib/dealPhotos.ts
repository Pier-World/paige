/**
 * Listing photos. Admins set one per deal (capital_deals.cover_image_url). A deal without one
 * gets a photo picked from its id, so the list and the deal page always agree.
 * Sources and rights: public/deal-photos/README.md.
 */
export const DEAL_PHOTOS = [
  'vault',
  'silos',
  'lens',
  'turbine',
  'ggtower',
  'stair',
  'manh',
  'seagram',
  'library',
  'hoover',
  'tunnel',
  'freeway',
  'dome',
  'damrow',
  'array',
  'lever',
  'lensup',
].map((name) => `/deal-photos/${name}.jpg`);

/** Small, stable string hash (FNV-1a). */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193);
  }
  return value >>> 0;
}

export function defaultDealPhoto(databaseId: string): string {
  return DEAL_PHOTOS[hash(databaseId) % DEAL_PHOTOS.length];
}

/** Both widths of a library photo, so large screens get a sharp one. Other addresses have one size. */
export function dealPhotoSrcSet(src: string): string | undefined {
  if (!DEAL_PHOTOS.includes(src)) return undefined;
  return `${src} 900w, ${src.replace(/\.jpg$/, '-1800.jpg')} 1800w`;
}

export function dealPhoto(deal: { databaseId: string; coverImageUrl: string }): string {
  return deal.coverImageUrl.trim() || defaultDealPhoto(deal.databaseId);
}
