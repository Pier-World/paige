/* Learned weights for the Network Atlas (Phase 3), run in shadow by the weekly grade.

   Atlas ranks by a product of six factors (thesis, role, place, stage, propensity, reach). Taking logs turns the
   product into a sum, so the hand-set ranking is a linear score with every weight equal to 1:
       log(rank) = 1*log(thesis) + 1*log(role) + ... + 1*log(reach)
   A logistic regression on those same six logs, trained on deal-tab outcomes (Interested or later = yes), learns how
   much each factor should really count. The penalty pulls every weight toward 1, not toward 0, so with few outcomes
   the learned model stays close to the hand-set one and only moves where the evidence is consistent.

   A learned version is only ever proposed, never switched on here: it has to beat the hand-set weights on deals it
   was not trained on (leave one deal out), with enough outcomes behind it (MIN_OUTCOMES). */

export const FACTORS = ['thesis', 'role', 'place', 'stage', 'propensity', 'reach'];
export const MIN_OUTCOMES = 200;
/* a fund type gets its own weights only once it has this many outcomes of its own */
export const MIN_OUTCOMES_PER_TYPE = 80;

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

/** rows: [{x: number[6] (logs of the factors), y: 0|1}]. Returns {w: number[6], b: number}. */
export function fitWeights(rows, { lambda = 1, iters = 3000, lr = 0.05 } = {}) {
  const k = FACTORS.length;
  const w = new Array(k).fill(1);
  let b = 0;
  if (!rows.length) return { w, b };
  const n = rows.length;
  for (let it = 0; it < iters; it++) {
    const gw = new Array(k).fill(0);
    let gb = 0;
    for (const { x, y } of rows) {
      let z = b;
      for (let j = 0; j < k; j++) z += w[j] * x[j];
      const e = sigmoid(z) - y;
      for (let j = 0; j < k; j++) gw[j] += e * x[j];
      gb += e;
    }
    for (let j = 0; j < k; j++) w[j] -= lr * (gw[j] / n + (lambda / n) * (w[j] - 1));
    b -= lr * (gb / n);
  }
  return { w: w.map((v) => +v.toFixed(3)), b: +b.toFixed(3) };
}

export const score = (w, x) => x.reduce((s, v, j) => s + w[j] * v, 0);

/** Share of (yes, no) pairs a score orders correctly; ties count half. null without both kinds. */
export function auc(rows, scoreOf) {
  const pos = rows.filter((r) => r.y === 1).map(scoreOf);
  const neg = rows.filter((r) => r.y === 0).map(scoreOf);
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const q of neg) win += p > q ? 1 : p === q ? 0.5 : 0;
  return +(win / (pos.length * neg.length)).toFixed(2);
}

/** Leave one deal out: train on the other deals, test on the held-out deal's tab. byDeal: {deal: rows}. */
export function leaveOneDealOut(byDeal, opts) {
  const deals = Object.keys(byDeal);
  const out = {};
  for (const d of deals) {
    const test = byDeal[d];
    if (!test.some((r) => r.y === 1) || !test.some((r) => r.y === 0)) continue;
    const train = deals.filter((x) => x !== d).flatMap((x) => byDeal[x]);
    if (!train.some((r) => r.y === 1)) continue;
    const m = fitWeights(train, opts);
    out[d] = { weights: m.w, hand_auc: auc(test, (r) => score(new Array(FACTORS.length).fill(1), r.x)), learned_auc: auc(test, (r) => score(m.w, r.x)) };
  }
  return out;
}
