import test from 'node:test';
import assert from 'node:assert/strict';
import { registerRecordHandlers, trustedRecordUrl } from '../electron/recordHandlers.ts';
import { RECORD_COMMANDS } from '../../database/contracts.ts';
import { RecordRepository } from '../../database/sqlite/repository.ts';
import { sampleBatch } from './fixtures/record-batch.mjs';

test('record permissions remain bound to the original application document', () => {
  assert.equal(trustedRecordUrl('file:///app/index.html#/history', 'file:///app/index.html'), true);
  assert.equal(trustedRecordUrl('https://untrusted.test', 'file:///app/index.html'), false);
  assert.equal(trustedRecordUrl('http://localhost:9999/', 'http://localhost:5173/'), false);
});

function connect(open) {
  const handlers = new Map();
  registerRecordHandlers({ handle: (channel, handler) => handlers.set(channel, handler) },
    event => { if (!event.trusted) throw new Error('허용되지 않은 기록 요청입니다.'); }, open);
  return { handlers, ask: (command, input) => handlers.get(`records:${command}`)({ trusted: true }, input) };
}

test('every record command reaches the repository and a refused one answers with its reason', () => {
  const { handlers, ask } = connect((records => () => records)(new RecordRepository(':memory:')));
  assert.deepEqual([...handlers.keys()], RECORD_COMMANDS.map(command => `records:${command}`));
  assert.deepEqual(ask('generation'), { ok: true, value: 0 });
  const batch = sampleBatch();
  assert.deepEqual(ask('write', batch), { ok: true, value: undefined });
  assert.deepEqual(ask('detail', 'one'), { ok: true, value: { record: batch.record, buckets: [] } });
  assert.equal(ask('history', { from: '2027-01-15', to: '2027-01-15' }).value.records.length, 1);
  assert.deepEqual(ask('clear'), { ok: true, value: 1 });
  assert.match(ask('write', batch).error, /삭제/);
  assert.match(ask('detail', { id: 'one' }).error, /식별자/);
  assert.match(ask('statistics', "2026-01-01' OR 1=1").error, /형식/);
});

test('another page opens nothing, and a records file that cannot be opened is tried again at the next request', () => {
  let opened = 0;
  const { handlers, ask } = connect(() => { opened++; throw new Error('지원하지 않는 데이터베이스 버전입니다.'); });
  assert.throws(() => handlers.get('records:clear')({ trusted: false }), /허용되지 않은/);
  assert.equal(opened, 0);
  assert.deepEqual(ask('generation'), { ok: false, error: '지원하지 않는 데이터베이스 버전입니다.' });
  ask('generation');
  assert.equal(opened, 2);
});
