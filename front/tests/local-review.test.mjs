import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createPostureScoreTimeline } from '../src/features/posture/scoreTimeline.ts';
import { readReviewSession } from '../src/features/records/reviewSession.ts';

test('independent sensor clocks keep time-weighted seconds, genuine zero and the final partial second', () => {
  const points = [];
  const timeline = createPostureScoreTimeline(0, batch => points.push(...batch));
  const reading = (currentScore, validMs) => ({ currentScore, validMs, scoreTimeSum: currentScore * validMs });
  timeline.sample('shoulder', 600, reading(80, 0));
  timeline.sample('shoulder', 1100, reading(80, 500));
  timeline.sample('neck', 900, reading(0, 0));
  assert.equal(points.length, 0);
  timeline.sample('neck', 1200, reading(0, 300));
  timeline.finish(1250);
  assert.deepEqual(points, [
    { second: 1, neck: 0, shoulder: 80, neckValidMs: 100, shoulderValidMs: 400 },
    { second: 2, neck: 0, shoulder: 80, neckValidMs: 200, shoulderValidMs: 100 },
  ]);
});

const raw = (startedAt, policy, mean, validMs) => ({ type: 'posture-session-summary', schemaVersion: 1,
  startedAt, endedAt: startedAt + 1000, scorePolicyVersions: { neck: policy, shoulder: policy },
  neck: { meanPoints: mean, validMs }, shoulder: { meanPoints: mean, validMs } });

test('older summary files still enforce the date range and validate scores', () => {
  assert.equal(readReviewSession(raw(10, 'v3', 80, 1000), 0, 100)?.neck.meanPoints, 80);
  assert.equal(readReviewSession(raw(10, 'v3', 80, 1000), 11, 100), null);
  assert.equal(readReviewSession(raw(10, 'v3', 102, 100), 0, 100), null);
});

test('daily posture cuts midnight, counts a session that has a timeline once and compares the last ten accumulated minutes', async () => {
  const compiled = await build({ entryPoints: ['src/features/records/dailyPostureReview.ts'],
    bundle: true, write: false, platform: 'node', format: 'esm' });
  const { summarizePostureDay } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const from = new Date('2026-11-21T00:00:00+09:00').getTime();
  const minute = 60_000, to = from + 1440 * minute;
  const id = '10223344-5566-7788-99aa-bbccddeeff01';
  const local = {
    id, startedAt: from - 5 * minute, endedAt: from + 10 * minute,
    scorePolicyVersions: { neck: 'neck-v1', shoulder: 'upper-body-balance-v1' },
    neck: { validMs: 15 * minute, meanPoints: 80, mostObservedBand: null },
    shoulder: { validMs: 0, meanPoints: null, mostObservedBand: null },
    points: Array.from({ length: 900 }, (_, i) => ({ second: i + 1, neck: i < 300 ? 20 : 90,
      neckValidMs: 1000, shoulder: null, shoulderValidMs: 0 })),
  };
  const detail = (recordId, start, length, score, policy = 'neck-v1') => ({
    record: { id: recordId, startedAt: start, updatedAt: start + length * minute, mode: 'turtle', scorePolicyVersion: policy },
    buckets: Array.from({ length }, (_, i) => ({ minute: start + i * minute, validMs: minute, scoreTimeSum: score * minute })),
  });
  const details = [detail('camera:8a0f425c-2d5e-4d22-a572-a8e7c165bbf4:' + id + ':turtle', from, 10, 20),
    detail('lunch:turtle', from + 720 * minute, 10, 90), detail('night:turtle', to - 10 * minute, 20, 60)];
  const { sessions, measuredMinutes, scores } = summarizePostureDay([local], details, from, to);
  assert.equal(sessions, 3);
  assert.equal(measuredMinutes, 30);
  assert.equal(scores[0].mean, 80);
  assert.deepEqual(scores[0].beforeLastTen, { mean: 90, validMinutes: 20 });
  assert.deepEqual(scores[0].lastTen, { mean: 60, validMinutes: 10 });
  assert.deepEqual(scores[0].periods.map(p => p.mean), [90, 90, 90, 90, 60, 60]);

  details[2].record.scorePolicyVersion = 'neck-v2';
  const changed = summarizePostureDay([local], details, from, to);
  assert.equal(changed.sessions, 3);
  assert.equal(changed.scores[0].mean, 60);
  assert.equal(changed.scores[0].beforeLastTen, null);
  assert.equal(changed.scores[0].lastTen, null);
  assert.deepEqual(changed.scores[0].periods, []);
});

test('neck sessions count five-minute bins from each session start, also for a session that began before midnight', async () => {
  const compiled = await build({ entryPoints: ['src/features/records/dailyPostureReview.ts'],
    bundle: true, write: false, platform: 'node', format: 'esm' });
  const { postureDay } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const from = new Date('2026-12-02T00:00:00+09:00').getTime();
  const minute = 60_000, to = from + 1440 * minute;
  const id = '10223344-5566-7788-99aa-bbccddeeff02';
  const local = {
    id, startedAt: from + 60 * minute, endedAt: from + 72 * minute,
    scorePolicyVersions: { neck: 'upper-body-neck-e19-v1-test', shoulder: 'upper-body-balance-v1-test' },
    neck: { validMs: 12 * minute, meanPoints: 75, mostObservedBand: null },
    shoulder: { validMs: 0, meanPoints: null, mostObservedBand: null },
    points: Array.from({ length: 720 }, (_, i) => ({ second: i + 1, neck: i < 300 ? 90 : 60,
      neckValidMs: i < 300 ? 1000 : 500, shoulder: null, shoulderValidMs: 0 })),
  };
  const start = from - 3 * minute;
  const night = { record: { id: 'night:turtle', startedAt: start, updatedAt: start + 10 * minute, mode: 'turtle', scorePolicyVersion: 'upper-body-neck-e19-v1-test' },
    buckets: Array.from({ length: 10 }, (_, i) => ({ minute: start + i * minute, validMs: minute, scoreTimeSum: 80 * minute })) };
  const { review, sessions } = postureDay([local], [night], from, to);
  assert.equal(review.sessions, 2);
  assert.deepEqual(sessions, [
    { id: 'night', policy: 'upper-body-neck-e19-v1-test', bins: [
      { minute: 0, weighted: 80 * 2 * minute, valid: 2 * minute }, { minute: 5, weighted: 80 * 5 * minute, valid: 5 * minute }] },
    { id, policy: 'upper-body-neck-e19-v1-test', bins: [
      { minute: 0, weighted: 90 * 5 * minute, valid: 5 * minute }, { minute: 5, weighted: 60 * 2.5 * minute, valid: 2.5 * minute },
      { minute: 10, weighted: 60 * minute, valid: minute }] },
  ]);
});
