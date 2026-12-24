import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { averageScore } from '../../database/contracts.ts';
import { CaptureRecorder } from '../../database/recorder.ts';
import { RecordRepository } from '../../database/sqlite/repository.ts';
import { emptyEyeTotals } from '../../database/eye.ts';
import { sampleBatch } from './fixtures/record-batch.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'moti-db-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'records.sqlite');
}
function measured(id = 'one') {
  const batch = sampleBatch();
  Object.assign(batch.record, { id, updatedAt: batch.record.startedAt + 1000, runMs: 1000, validMs: 500, scoreTimeSum: 25000, longestContinuousMs: 500 });
  batch.buckets = [{ minute: batch.record.startedAt, runMs: 1000, validMs: 500, scoreTimeSum: 25000, deviationMs: 0, deviationEpisodeCount: 0 }];
  return batch;
}
const { startedAt, offsetMinutes } = sampleBatch().record;
const day = new Date(startedAt - offsetMinutes * 60_000).toISOString().slice(0, 10);
function measuredEye(id = 'eye') {
  const totals = { ...emptyEyeTotals(), runMs: 1000, validMs: 500, blinks: 2 };
  return { schemaVersion: 1, generation: 0, sequence: 0, buckets: [{ minute: startedAt, ...totals }],
    record: { ...totals, id, mode: 'eye', startedAt, updatedAt: startedAt + 1000, offsetMinutes, policyVersion: 'eye-habits-v2', status: 'running' } };
}
function typed(id = 'keyboard', date = day) {
  return { schemaVersion: 1, generation: 0, sequence: 0,
    record: { id, startedAt, updatedAt: startedAt + 1000, offsetMinutes, status: 'running', policyVersion: 'ansi-qwerty-touch:2.0.0',
      recognitionVersion: 'hands-label-distance-v2', nearbyCredit: 70, total: 10 },
    counts: [{ date, code: 'KeyA', context: 'plain', finger: 'left:pinky', verdict: 'preferred', reason: 'preferred-finger', count: 8 },
      { date, code: 'KeyA', context: 'plain', finger: 'left:ring', verdict: 'nearby', reason: 'neighboring-finger', count: 2 }] };
}

test('records survive a restart, a retry is stored once and measurements cut off by it become interrupted', t => {
  const file = fixture(t); let db = new RecordRepository(file);
  const batch = measured(); db.write(batch); db.write(batch);
  db.writeEye(measuredEye()); db.writeKeyboard(typed());
  const finished = measured('done'); finished.record.status = 'finished'; db.write(finished);
  assert.deepEqual(db.detail('one'), { record: batch.record, buckets: batch.buckets });
  assert.equal(db.integrity(), 'ok'); db.close(); db = new RecordRepository(file);
  assert.deepEqual(db.detail('one'), { record: { ...batch.record, status: 'interrupted' }, buckets: batch.buckets });
  assert.equal(db.eyeDetail('eye').record.status, 'interrupted');
  assert.equal(db.keyboardDetail('keyboard').record.status, 'interrupted');
  assert.equal(db.detail('done').record.status, 'finished');
  assert.throws(() => db.write({ ...batch, sequence: 1 }), /이미 종료/); db.close();
});
test('a refused batch rolls back both its record and its buckets', t => {
  const db = new RecordRepository(fixture(t)); const bad = measured(); bad.record.scoreTimeSum = 20000;
  assert.throws(() => db.write(bad), /합계/);
  assert.throws(() => db.detail('one'), /찾을/);
  db.write(measured()); assert.equal(db.detail('one').record.scoreTimeSum, 25000); db.close();
});
test('sequence conflicts, changed policies, shrinking totals and measurements begun before a deletion are refused', () => {
  const db = new RecordRepository(':memory:'); const batch = measured(); db.write(batch);
  assert.throws(() => db.write({ ...batch, record: { ...batch.record, status: 'finished' } }), /다른 기록/);
  assert.throws(() => db.write({ ...batch, sequence: 2 }), /순서/);
  const next = () => ({ ...structuredClone(batch), sequence: 1 });
  const policy = next(); policy.record.scorePolicyVersion = 'turtle-v2'; assert.throws(() => db.write(policy), /고정 정보/);
  const shorter = next(); shorter.record.runMs = 900; shorter.record.updatedAt -= 100; shorter.buckets[0].runMs = 900;
  assert.throws(() => db.write(shorter), /누적값/);
  assert.deepEqual(db.detail('one').record, batch.record);
  assert.equal(db.clear(), 1); assert.throws(() => db.write(batch), /삭제/);
  db.write({ ...measured('two'), generation: 1 }); assert.equal(db.detail('two').record.id, 'two');
});
test('keyboard totals are stored once, never decrease and count on the day they were typed', () => {
  const db = new RecordRepository(':memory:'), value = typed(); db.writeKeyboard(value); db.writeKeyboard(value);
  assert.deepEqual(db.keyboardDetail('keyboard'), { record: value.record, counts: value.counts });
  const next = structuredClone(value); next.sequence++; next.counts[0].count++; next.record.total++; db.writeKeyboard(next);
  const bad = structuredClone(next); bad.sequence++; bad.counts[0].count--; bad.counts[1].count++;
  assert.throws(() => db.writeKeyboard(bad), /누적값/);
  assert.equal(db.keyboardDetail('keyboard').record.total, 11);
  const tomorrow = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  assert.deepEqual(db.keyboardStatistics({ from: day, to: day }).map(row => row.counts.length), [2]);
  assert.deepEqual(db.keyboardStatistics({ from: tomorrow, to: tomorrow }), []);
});
test('deleting leaves nothing of the records in the file', t => {
  const file = fixture(t), db = new RecordRepository(file);
  for (let index = 0; index < 200; index++) db.write(measured(`erase-me-${index}`));
  db.writeKeyboard(typed('erase-me-keyboard'));
  assert.ok(readFileSync(file).length + statSync(`${file}-wal`).size > 0);
  db.clear();
  assert.deepEqual(db.history({ from: day, to: day }), { hasMore: false, records: [] });
  assert.equal(readFileSync(file).includes('erase-me'), false);
  assert.equal(statSync(`${file}-wal`).size, 0); db.close();
});
test('a busy file refuses the write without damage and the retry succeeds', t => {
  const file = fixture(t); const db = new RecordRepository(file); const lock = new DatabaseSync(file);
  lock.exec('BEGIN IMMEDIATE'); assert.throws(() => db.write(measured()), /locked/); lock.exec('ROLLBACK'); lock.close();
  db.write(measured()); assert.equal(db.integrity(), 'ok'); db.close();
});
test('files of another program, a newer version or broken content are refused and left as they were', t => {
  const file = fixture(t); const db = new RecordRepository(file); db.write(measured()); db.close();
  const future = new DatabaseSync(file); future.exec('PRAGMA user_version=99'); future.close();
  const foreign = `${file}.foreign`, other = new DatabaseSync(foreign);
  other.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES('preserve')"); other.close();
  const corrupt = `${file}.corrupt`; writeFileSync(corrupt, 'do not overwrite');
  for (const [path, message] of [[file, /버전/], [foreign, /다른 데이터베이스/], [corrupt, /not a database/]]) {
    const before = readFileSync(path);
    assert.throws(() => new RecordRepository(path), message);
    assert.deepEqual(readFileSync(path), before);
  }
});
test('history holds upper-body and eye records only, in bounded and complete pages', () => {
  const db = new RecordRepository(':memory:'); db.writeKeyboard(typed()); db.writeEye(measuredEye());
  assert.deepEqual(db.history({ from: day, to: day }).records.map(record => record.mode), ['eye']);
  assert.equal(db.clear(), 1);
  for (let index = 0; index < 102; index++) db.write({ ...measured('page-' + index), generation: 1 });
  const first = db.history({ from: day, to: day }), second = db.history({ from: day, to: day, offset: 100 });
  assert.equal(first.records.length, 100); assert.equal(first.hasMore, true);
  assert.equal(second.records.length, 2); assert.equal(second.hasMore, false);
  assert.equal(new Set([...first.records, ...second.records].map(record => record.id)).size, 102);
});

function add(db, id, start, duration, score, mode = 'turtle', version = 'v1') {
  const capture = new CaptureRecorder({ ...sampleBatch().record, id, mode, scorePolicyVersion: version,
    startedAt: start, updatedAt: start, offsetMinutes: 0 }, 0);
  for (let at = 0; at <= duration; at += 500) capture.sample(at, {
    validMs: score === null ? 0 : at, scoreTimeSum: score === null ? 0 : at * score, currentScore: score, deviationMs: 0, deviationEpisodeCount: 0,
  });
  capture.finish(duration); db.write(capture.batch(0));
}
test('hourly statistics weigh scores by time, keep a measured zero and separate policies and modes', () => {
  const db = new RecordRepository(':memory:'); const start = Date.parse('2026-09-19T10:00:00Z');
  add(db, 'long', start, 9000, 100); add(db, 'zero', start, 1000, 0); add(db, 'missing', start, 1000, null);
  add(db, 'balance', start, 1000, 20, 'balance'); add(db, 'newversion', start, 1000, 10, 'turtle', 'v2');
  const rows = db.statistics({ from: '2026-09-19', to: '2026-09-19' });
  assert.equal(rows.length, 3);
  const row = rows.find(row => row.mode === 'turtle' && row.scorePolicyVersion === 'v1');
  assert.equal(averageScore(row), 90); assert.equal(row.sessionCount, 3); assert.equal(row.runMs - row.validMs, 1000);
  assert.deepEqual([...row.recordIds].sort(), ['long', 'missing', 'zero']);
  assert.equal(averageScore(rows.find(row => row.mode === 'balance')), 20);
  assert.equal(averageScore(rows.find(row => row.scorePolicyVersion === 'v2')), 10);
});
test('observations across midnight belong to their own days while history keeps the start day', () => {
  const db = new RecordRepository(':memory:'); add(db, 'midnight', Date.parse('2026-12-31T23:59:59Z'), 2000, 50);
  const rows = db.statistics({ from: '2026-12-31', to: '2027-01-01' });
  assert.deepEqual(rows.map(row => [row.date, row.hour, row.validMs, row.sessionCount]), [['2026-12-31', '23', 1000, 1], ['2027-01-01', '00', 1000, 1]]);
  assert.equal(db.history({ from: '2027-01-01', to: '2027-01-01' }).records.length, 0);
  assert.equal(db.history({ from: '2026-12-31', to: '2026-12-31' }).records.length, 1);
});
