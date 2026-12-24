import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { recordStore } from './fixtures/record-store.mjs';
test('renderer retries the same failed batch and close flushes records before acknowledging', async () => {
  const store = recordStore(), { db, writes, close } = store;
  const fail = () => store.fail('write', 'temporary disk failure');
  fail();
  globalThis.window = { dispatchEvent() {}, motiRecords: store.api };
  const compiled = await build({ entryPoints: ['src/features/records/recording.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
  const service = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const at = performance.now();
  const sink = service.beginPostureRecording({ mode: 'turtle', scorePolicyVersion: 'v1', habitPolicyVersion: 'h1', at, epoch: 1800000000000 });
  sink.sample(at, { validMs: 0, scoreTimeSum: 0, currentScore: 100, deviationMs: 0, deviationEpisodeCount: 0 });
  sink.sample(at + 500, { validMs: 500, scoreTimeSum: 50000, currentScore: 100, deviationMs: 0, deviationEpisodeCount: 0 });
  sink.finish(at + 1000);
  await assert.rejects(service.retryRecordings(), /temporary/);
  assert.match(service.recordingMessage(), /저장 실패/);
  await service.retryRecordings();
  assert.deepEqual(writes[0], writes[1]);
  assert.equal(db.detail(writes[0].record.id).record.status, 'finished');
  assert.equal(await close(), true);
  // A still-active recording must also flush on close; failure must veto the close.
  fail();
  const nextAt = performance.now();
  const activeSink = service.beginPostureRecording({ mode: 'balance', scorePolicyVersion: 'v1', habitPolicyVersion: 'h1', at: nextAt, epoch: 1800000060000 });
  activeSink.sample(nextAt, { validMs: 0, scoreTimeSum: 0, currentScore: 0, deviationMs: 0, deviationEpisodeCount: 0 });
  activeSink.sample(nextAt + 100, { validMs: 100, scoreTimeSum: 0, currentScore: 0, deviationMs: 0, deviationEpisodeCount: 0 });
  assert.equal(await close(), false);
  const failedCloseBatch = writes.at(-1);
  assert.throws(() => db.detail(failedCloseBatch.record.id));
  assert.equal(await close(), true);
  assert.deepEqual(writes.at(-1), failedCloseBatch);
  assert.equal(db.detail(failedCloseBatch.record.id).record.status, 'finished');
  // A single upper-body capture persists both components, including close/retry.
  const pairAt = performance.now();
  for (const [mode, score] of [['turtle', 80], ['balance', 60]]) {
    const part = service.beginPostureRecording({ id: `paired:${mode}`, mode, scorePolicyVersion: 'upper-body-test-v2',
      habitPolicyVersion: 'weighted-reference-deviation-v2', at: pairAt, epoch: 1800000120000 });
    part.sample(pairAt, { validMs: 0, scoreTimeSum: 0, currentScore: score, deviationMs: 0, deviationEpisodeCount: 0 });
    part.sample(pairAt + 100, { validMs: 100, scoreTimeSum: score * 100, currentScore: score, deviationMs: 0, deviationEpisodeCount: 0 });
  }
  fail();
  assert.equal(await close(), false);
  assert.equal(await close(), true);
  const neck = db.detail('paired:turtle').record;
  const balance = db.detail('paired:balance').record;
  assert.equal(neck.startedAt, balance.startedAt);
  assert.equal(neck.scoreTimeSum / neck.validMs, 80);
  assert.equal(balance.scoreTimeSum / balance.validMs, 60);
  assert.equal(neck.status, 'finished'); assert.equal(balance.status, 'finished');
  delete globalThis.window;
});
