import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
// @ts-expect-error The Tailwind config is plain JavaScript without types.
import config from '../../tailwind.config.js';

const src = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Class prefixes whose value is a color. */
const COLOR_UTILITY =
  'bg|text|border(?:-[trblxyse])?|ring|ring-offset|divide|outline|fill|stroke|placeholder|decoration|caret|shadow|from|via|to';

function colorNames(colors: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(colors).flatMap(([key, value]) => {
    const name = key === 'DEFAULT' ? prefix : [prefix, key].filter(Boolean).join('-');
    return typeof value === 'object' && value !== null
      ? colorNames(value as Record<string, unknown>, name)
      : [name];
  });
}

async function generatedClasses(classes: string[]): Promise<Set<string>> {
  const content = [{ raw: classes.join(' '), extension: 'html' }];
  const result = await postcss([tailwindcss({ ...config, content })]).process('@tailwind utilities;', {
    from: undefined,
  });
  const found = new Set<string>();
  postcss.parse(result.css).walkRules((rule) => {
    for (const match of rule.selector.matchAll(/\.((?:\\.|[\w-])+)/g)) found.add(match[1].replace(/\\/g, ''));
  });
  return found;
}

test('every color class with an opacity produces CSS', async () => {
  const names = colorNames(config.theme.extend.colors).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    `(?<![\\w-])(?:${COLOR_UTILITY})-(?:${names.join('|')})/(?:\\d+|\\[[\\d.]+\\])`,
    'g'
  );
  const used = new Set<string>();
  for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(tsx|ts|css)$/.test(file) || file.endsWith('.test.ts')) continue;
    for (const match of readFileSync(join(src, file), 'utf8').matchAll(pattern)) used.add(match[0]);
  }
  assert.ok(used.size > 20, `expected to find opacity classes, found ${used.size}`);

  const generated = await generatedClasses([...used]);
  assert.deepEqual([...used].filter((name) => !generated.has(name)), []);
});

test('a semantic color stays a plain variable until it has an opacity', async () => {
  const content = [{ raw: 'bg-card bg-card/90', extension: 'html' }];
  const { css } = await postcss([tailwindcss({ ...config, content })]).process('@tailwind utilities;', {
    from: undefined,
  });
  assert.match(css, /\.bg-card \{[^}]*background-color: var\(--card\)/);
  assert.match(css, /color-mix\(in srgb, var\(--card\) calc\(0\.9 \* 100%\), transparent\)/);
});
