// The draw in the party lobby (public/js/draw-plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planDraw, drawStepAt, DRAW_MS } from '../public/js/draw-plan.js';

const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const pool = ['kart', 'tanks', 'chess', 'quiz', 'duel'];

test('ends on the drawn game, within the run time', () => {
  for (let s = 0; s < 50; s++) {
    let x = s * 7919 % 1000;
    const rng = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    const plan = planDraw(pool, 'chess', rng);
    assert.equal(plan.at(-1).id, 'chess');
    assert.ok(plan.at(-1).at <= DRAW_MS);
    assert.equal(plan[0].at, 0);
  }
});

test('never the same game twice in a row, and the drawn game only at the end', () => {
  const plan = planDraw(pool, 'quiz', seq([0, 0, 0.99, 0.5]));
  for (let i = 1; i < plan.length; i++) assert.notEqual(plan[i].id, plan[i - 1].id);
  assert.ok(plan.slice(0, -1).every((s) => s.id !== 'quiz'));
});

test('slows down: every gap is at least as long as the one before', () => {
  const plan = planDraw(pool, 'kart', seq([0.3]));
  const gaps = plan.slice(1).map((s, i) => s.at - plan[i].at);
  for (let i = 1; i < gaps.length - 1; i++) assert.ok(gaps[i] >= gaps[i - 1], `gap ${i}`);
  assert.ok(plan.length >= 8 && plan.length <= 20, `${plan.length} steps`);
});

test('a pool of one game (or only the drawn one) still works', () => {
  assert.deepEqual(planDraw(['kart'], 'kart').map((s) => s.id), ['kart']);
  const plan = planDraw(['kart', 'tanks'], 'kart', seq([0.5]));
  assert.equal(plan.at(-1).id, 'kart');
  assert.deepEqual(plan.map((s) => s.id), ['tanks', 'kart']);
});

test('drawStepAt plays the plan back', () => {
  const plan = planDraw(pool, 'duel', seq([0.1, 0.7]));
  assert.equal(drawStepAt(plan, 0), plan[0]);
  assert.equal(drawStepAt(plan, DRAW_MS + 100).id, 'duel');
  assert.equal(drawStepAt(plan, plan[2].at + 1), plan[2]);
});
