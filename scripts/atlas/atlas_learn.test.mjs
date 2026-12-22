import test from 'node:test';
import assert from 'node:assert/strict';
import { fitWeights, auc, leaveOneDealOut, FACTORS } from './atlas_learn.mjs';

const k = FACTORS.length;
const row = (vals, y) => ({ x: vals, y });

test('with no outcomes the weights stay at the hand-set 1', () => {
  assert.deepEqual(fitWeights([]).w, new Array(k).fill(1));
});

test('a factor that separates yes from no gains weight; one that does not stays near 1', () => {
  const rows = [];
  for (let i = 0; i < 60; i++) {
    const yes = i % 3 === 0;
    const noise = ((i * 7) % 10) / 10 - 0.5;
    // reach (index 5) drives the outcome; thesis (index 0) is noise
    rows.push(row([Math.log(0.5) + noise * 0.1, 0, 0, 0, 0, yes ? Math.log(0.95) : Math.log(0.4)], yes ? 1 : 0));
  }
  const { w } = fitWeights(rows);
  assert.ok(w[5] > 1.5, `reach weight ${w[5]}`);
  assert.ok(Math.abs(w[1] - 1) < 0.05, `role weight ${w[1]} has no signal and stays near 1`);
});

test('auc orders pairs and counts ties half', () => {
  const rows = [row([1], 1), row([0], 0), row([1], 0)];
  assert.equal(auc(rows, (r) => r.x[0]), 0.75);
  assert.equal(auc([row([1], 1)], (r) => r.x[0]), null);
});

test('leave one deal out skips deals without both outcomes', () => {
  const z = new Array(k).fill(0);
  const byDeal = {
    A: [row(z.map((v, j) => (j === 5 ? 0 : -1)), 1), row(z.map(() => -1), 0)],
    B: [row(z.map((v, j) => (j === 5 ? 0 : -1)), 1), row(z.map(() => -1), 0)],
    C: [row(z.map(() => -1), 0)],
  };
  const out = leaveOneDealOut(byDeal, { iters: 200 });
  assert.deepEqual(Object.keys(out).sort(), ['A', 'B']);
  assert.equal(out.A.learned_auc, 1);
});
