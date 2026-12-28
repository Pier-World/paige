import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DEAL_PHOTOS, dealPhoto, dealPhotoSrcSet, defaultDealPhoto } from './dealPhotos.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('every library photo exists in both widths, and no file is unused', () => {
  const expected = DEAL_PHOTOS.flatMap((path) => [path, path.replace(/\.jpg$/, '-1800.jpg')]);
  for (const path of expected) assert.ok(existsSync(join(root, 'public', path)), path);
  const files = readdirSync(join(root, 'public/deal-photos')).filter((name) => name.endsWith('.jpg'));
  assert.equal(files.length, expected.length);
});

test('a deal without a photo always gets the same library photo', () => {
  const id = '00000000-0000-4000-8000-000000000100';
  assert.equal(defaultDealPhoto(id), defaultDealPhoto(id));
  assert.ok(DEAL_PHOTOS.includes(defaultDealPhoto(id)));
  assert.equal(dealPhoto({ databaseId: id, coverImageUrl: '  ' }), defaultDealPhoto(id));
});

test('a photo set by an admin wins, and is served at its one size', () => {
  const url = 'https://example.com/photo.jpg';
  assert.equal(dealPhoto({ databaseId: 'x', coverImageUrl: ` ${url} ` }), url);
  assert.equal(dealPhotoSrcSet(url), undefined);
  assert.match(dealPhotoSrcSet(DEAL_PHOTOS[0]) ?? '', /900w, .*-1800\.jpg 1800w$/);
});

test('the migration only assigns photos the app ships', () => {
  const sql = readFileSync(
    join(root, 'supabase/migrations/20261228230000_deal_photos_and_closed_names.sql'),
    'utf8'
  );
  const paths = [...sql.matchAll(/^\s+'(\/deal-photos\/[^']+)',?$/gm)].map((match) => match[1]);
  assert.deepEqual([...paths].sort(), [...DEAL_PHOTOS].sort());
});
