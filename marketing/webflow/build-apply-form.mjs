// Builds marketing/webflow/membership-apply.html (the joinpier.com Webflow embed) from
// src/membership-apply.template.html, filling the option lists from the edge function's lib.ts
// so the form and the server always agree. Run: node --experimental-strip-types marketing/webflow/build-apply-form.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lib from '../../supabase/functions/membership-apply/lib.ts';

const here = dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const chips = (name, options, type = 'radio') =>
  options.map((o) => `<label class="pa-opt"><input type="${type}" name="${name}" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join('');
const opts = (options) => options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');

// Pier's chapter cities as suggestions (src/lib/chapters.ts); any city is accepted.
const CITIES = ['New York City', 'San Francisco', 'Miami', 'Los Angeles', 'Austin', 'London', 'Toronto', 'Helsinki', 'Boston', 'Tokyo', 'Seoul', 'Mexico City', 'Madrid', 'Jersey City', 'Washington, D.C.'];

const out = readFileSync(join(here, 'src/membership-apply.template.html'), 'utf8')
  .replace('__CITIES__', CITIES.map((c) => `<li role="option" data-v="${esc(c)}">${esc(c)}</li>`).join(''))
  .replace('__INVESTOR_ROLES__', chips('investor_role', lib.INVESTOR_ROLES))
  .replace('__LP_TYPES__', opts(lib.LP_TYPES))
  .replace('__CHECK_SIZES__', chips('check_size', lib.CHECK_SIZES))
  .replace('__FUND_NUMBERS__', chips('fund_number', lib.FUND_NUMBERS))
  .replace('__FUND_STRATEGIES__', chips('fund_strategy', lib.FUND_STRATEGIES))
  .replace('__FUND_SIZES__', chips('fund_target_size', lib.FUND_SIZES))
  .replace('__INTERESTS__', chips('interests', lib.INTERESTS, 'checkbox'))
  .replace('__HEARD_FROM__', opts(lib.HEARD_FROM));

if (/__[A-Z_]+__/.test(out)) throw new Error('Unfilled placeholder in template');
writeFileSync(join(here, 'membership-apply.html'), out);
console.log(`membership-apply.html: ${out.length} bytes`);
