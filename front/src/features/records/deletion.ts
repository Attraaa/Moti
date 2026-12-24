import { recordsApi, recordValue } from './api';
import { discardDeletedRecordings } from './recording';
import { recordsChanged } from './refresh';

let pending = false;
const listeners = new Set<() => void>();
const setPending = (next: boolean) => { pending = next; listeners.forEach(listener => listener()); };

export const recordingDeletionPending = () => pending;
export function subscribeRecordingDeletion(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Deletes every stored record. Measurements that are running end too; their next save would refer to deleted records. */
export async function deleteAllRecords() {
  if (pending) throw new Error('이미 기록을 삭제하고 있어요.');
  setPending(true);
  try {
    await recordValue(recordsApi().clear());
    discardDeletedRecordings();
    window.dispatchEvent(new Event('moti-stop-measurement'));
    recordsChanged();
    try { await recordsApi().clearPostureTimelines(); }
    catch { throw new Error('통계와 학습이력은 삭제했지만 상체 초 단위 기록을 모두 지우지 못했어요. 다시 시도해 주세요.'); }
  } finally { setPending(false); }
}
