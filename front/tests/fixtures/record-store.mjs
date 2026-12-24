import { RECORD_COMMANDS } from '../../../database/contracts.ts';
import { RecordRepository } from '../../../database/sqlite/repository.ts';

/**
 * `window.motiRecords` over a real in-memory repository, the way the preload and the main process connect them.
 * fail(command, message) makes the next call of that command fail once; writes keeps every batch the page sent,
 * including failed ones, so retries can be compared; close() is the window's question before it closes.
 */
export function recordStore() {
  const db = new RecordRepository(':memory:'), failures = [], writes = [];
  let closing;
  const run = command => async input => {
    const value = structuredClone(input);
    if (command.startsWith('write')) writes.push(value);
    const failure = failures.findIndex(item => item.command === command);
    if (failure >= 0) return { ok: false, error: failures.splice(failure, 1)[0].message };
    try { return { ok: true, value: db[command](value) }; }
    catch (error) { return { ok: false, error: error.message }; }
  };
  const api = { ...Object.fromEntries(RECORD_COMMANDS.map(command => [command, run(command)])),
    onClosing: handler => { closing = handler; return () => {}; } };
  return { db, api, writes, fail: (command, message) => failures.push({ command, message }), close: () => closing() };
}
