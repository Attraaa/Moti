import { CaptureRecorder } from '../../../../database/recorder';
import type { CaptureEvaluation } from '../../../../database/recorder';
import { emptyTotals } from '../../../../database/contracts';
import type { RecordMode } from '../../../../database/contracts';
import { recordsApi, recordValue } from './api';
import { recordsChanged } from './refresh';

export interface CaptureStart { id?: string; mode: RecordMode; scorePolicyVersion: string; habitPolicyVersion: string; at: number; epoch: number }
export interface CaptureSink { sample(at: number, evaluation: CaptureEvaluation): void; finish(at: number): void }
type Active = { collector: CaptureRecorder; generation: Promise<number>; saving: Promise<void> | null; timer: ReturnType<typeof setInterval>; stopped: boolean; error: string | null };
const active = new Set<Active>();
const listeners = new Set<() => void>();
interface RecorderParticipant {
  retry(): Promise<void>;
  finish(): void;
  discard(): void;
  error(): string | null;
  isRunning?(id: string): boolean;
}
const participants = new Set<RecorderParticipant>();
export function registerRecorder(participant: RecorderParticipant) { participants.add(participant); return () => { participants.delete(participant); }; }
let message = '측정한 기록은 이 PC에 저장됩니다.';
const failure = () => [...active].find(entry => entry.error)?.error ?? [...participants].map(item => item.error()).find(Boolean) ?? null;
const announce = (next: string) => {
  const error = failure();
  const value = error ? `저장 실패: ${error} 앱을 닫기 전에 저장을 재시도해 주세요.` : next;
  if (value === message) return;
  message = value; listeners.forEach(listener => listener());
};
export const announceRecording = announce;
export const subscribeRecording = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const recordingMessage = () => message;
export const recordingFailed = () => failure() !== null;
export const isRecordingHere = (id: string) =>
  [...active].some(entry => !entry.stopped && entry.collector.record.id === id)
  || [...participants].some(item => item.isRunning?.(id));

async function save(entry: Active) {
  if (entry.saving) return entry.saving;
  entry.saving = (async () => {
    try {
      const generation = await entry.generation;
      if (!active.has(entry)) return;
      do {
        const batch = entry.collector.batch(generation);
        if (!batch) break;
        await recordValue(recordsApi().write(batch));
        if (!active.has(entry)) return;
        entry.collector.acknowledge();
        if (batch.record.status !== 'running') { active.delete(entry); recordsChanged(); break; }
      } while (entry.stopped || entry.collector.hasPending);
      entry.error = null;
      announce('측정 기록이 이 PC에 저장되었습니다.');
    } catch (error) {
      if (!active.has(entry)) return;
      entry.error = error instanceof Error ? error.message : String(error);
      entry.generation = recordValue(recordsApi().generation());
      void entry.generation.catch(() => {});
      announce(`저장 실패: ${error instanceof Error ? error.message : String(error)} 앱을 닫기 전에 저장을 재시도해 주세요.`);
      throw error;
    } finally { entry.saving = null; }
  })();
  return entry.saving;
}

export function beginPostureRecording(start: CaptureStart): CaptureSink {
  const noop = { sample: () => {}, finish: () => {} };
  if (!window.motiRecords) { announce('기록은 Moti 앱에서만 저장됩니다. 현재 측정은 저장되지 않습니다.'); return noop; }
  const collector = new CaptureRecorder({ ...emptyTotals(), id: start.id ?? crypto.randomUUID(), mode: start.mode,
    startedAt: start.epoch, updatedAt: start.epoch, offsetMinutes: new Date(start.epoch).getTimezoneOffset(),
    scorePolicyVersion: start.scorePolicyVersion, habitPolicyVersion: start.habitPolicyVersion, longestContinuousMs: 0, status: 'running' }, start.at);
  const generation = recordValue(recordsApi().generation());
  // Attach a handler immediately; save retains the rejection for the visible retry path.
  void generation.catch(() => {});
  const entry: Active = { collector, generation, saving: null, stopped: false, error: null, timer: setInterval(() => {
    collector.advance(performance.now()); void save(entry).catch(() => {});
  }, 1000) };
  active.add(entry);
  const finish = (at: number) => {
    if (entry.stopped) return;
    clearInterval(entry.timer); entry.stopped = true; collector.finish(at);
    void save(entry).catch(() => {});
  };
  announce('측정 기록 저장 중');
  return { sample: (at, evaluation) => collector.sample(at, evaluation), finish };
}

export async function retryRecordings() {
  await Promise.all([...active].map(entry => save(entry)).concat([...participants].map(item => item.retry())));
}
export async function finishRecordings() {
  participants.forEach(item => item.finish());
  for (const entry of active) {
    clearInterval(entry.timer); entry.stopped = true; entry.collector.finish(performance.now());
  }
  await retryRecordings();
}
/** Stops every measurement and saves its last batch before the window closes. */
export async function stopAndSaveRecordings() {
  window.dispatchEvent(new Event('moti-stop-measurement'));
  await finishRecordings();
}
/** Drops running and unsaved records after every stored record was deleted. */
export function discardDeletedRecordings() {
  participants.forEach(item => item.discard());
  for (const entry of active) {
    clearInterval(entry.timer); entry.stopped = true; entry.collector.finish(performance.now()); active.delete(entry);
  }
  announce('기록을 모두 삭제했습니다. 새 측정부터 다시 저장됩니다.');
}

if (typeof window !== 'undefined') window.motiRecords?.onClosing(async () => {
  try { await stopAndSaveRecordings(); return true; } catch { return false; }
});
