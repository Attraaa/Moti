import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { RECORD_COMMANDS } from '../../database/contracts.ts';
import type { RecordsResult } from '../../database/contracts.ts';
import type { RecordRepository } from '../../database/sqlite/repository.ts';

export function trustedRecordUrl(actual: string, expected: string) {
  try {
    const a = new URL(actual), b = new URL(expected);
    a.hash = ''; b.hash = '';
    return a.href === b.href;
  } catch { return false; }
}

/** `records:<command>` runs the repository function of that name and answers with its value or its error text. */
export function registerRecordHandlers(ipc: Pick<IpcMain, 'handle'>, trusted: (event: IpcMainInvokeEvent) => void, open: () => RecordRepository) {
  for (const command of RECORD_COMMANDS) {
    ipc.handle(`records:${command}`, (event, input: unknown): RecordsResult<unknown> => {
      trusted(event);
      try {
        const records = open();
        return { ok: true, value: (records[command] as (input: unknown) => unknown).call(records, input) };
      } catch (error) { return { ok: false, error: error instanceof Error ? error.message : '기록 요청에 실패했습니다.' }; }
    });
  }
}
