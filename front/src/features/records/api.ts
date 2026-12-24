import type { RecordsApi, RecordsResult } from '../../../../database/contracts.ts';
import type { PostureTimelineBatch } from './postureTimelineContract';
import type { DailyTimelineSession } from './reviewSession';

declare global { interface Window { motiRecords?: RecordsApi & {
  writePostureTimeline(batch: PostureTimelineBatch): Promise<void>;
  readPostureDay(from: number, to: number): Promise<DailyTimelineSession[]>;
  clearPostureTimelines(): Promise<void>;
  onClosing(listener: () => Promise<boolean>): () => void } } }

/** The records of this data folder. They are files of the Electron main process, so a plain browser has none. */
export function recordsApi() {
  if (!window.motiRecords) throw new Error('기록은 Moti 앱에서만 볼 수 있습니다.');
  return window.motiRecords;
}
export async function recordValue<T>(promise: Promise<RecordsResult<T>>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.error);
  return result.value;
}
