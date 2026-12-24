import { keyboardCountKey, KEYBOARD_CODES } from '../../../../database/keyboard';
import type { KeyboardBatch, KeyboardCount, KeyboardInputQuality, KeyboardRecord } from '../../../../database/keyboard';
import { localDateKey } from '../../../../database/contracts';
import { recordsApi, recordValue } from '../records/api';
import { announceRecording, registerRecorder } from '../records/recording';
import { recordsChanged } from '../records/refresh';
import { ANSI_QWERTY_TOUCH_POLICY_V1 } from './fingerPolicy';
import type { KeyboardLiveResult } from './runtime';

export class KeyboardCollector {
  readonly counts = new Map<string, KeyboardCount>();
  sequence = 0;
  private pending: KeyboardBatch | null = null;
  private seen = new Set<number>();
  readonly record: KeyboardRecord;
  constructor(record: KeyboardRecord) { this.record = record; }
  press(result: KeyboardLiveResult, epoch: number) {
    if (this.record.status !== 'running' || !KEYBOARD_CODES.has(result.code) || this.seen.has(result.id)) return;
    this.seen.add(result.id);
    // Sequence IDs are only transient deduplication metadata and are never stored.
    if (this.seen.size > 256) this.seen.delete(this.seen.values().next().value!);
    this.record.updatedAt = Math.max(epoch, this.record.updatedAt);
    const row: KeyboardCount = { date: localDateKey(this.record.updatedAt, this.record.offsetMinutes), code: result.code,
      context: result.context, finger: result.evaluation.observed, verdict: result.evaluation.verdict,
      reason: result.evaluation.reason, count: 1 };
    const key = keyboardCountKey(row), previous = this.counts.get(key);
    this.counts.set(key, { ...row, count: (previous?.count ?? 0) + 1 }); this.record.total += 1;
  }
  finish(epoch: number) { if (this.record.status === 'running') { this.record.updatedAt = Math.max(epoch, this.record.updatedAt); this.record.status = 'finished'; this.seen.clear(); } }
  /** While running, each periodic save carries the time so far, so a record that stops saving can be told apart. */
  touch(epoch: number) { if (this.record.status === 'running') this.record.updatedAt = Math.max(epoch, this.record.updatedAt); }
  batch(generation: number) {
    return this.pending ??= { schemaVersion: 1, generation, sequence: this.sequence,
      record: { ...this.record }, counts: [...this.counts.values()].map(row => ({ ...row })) };
  }
  acknowledge() { this.pending = null; this.sequence += 1; }
}
type Active = { collector: KeyboardCollector; generation: Promise<number>; timer: ReturnType<typeof setInterval>;
  saving: Promise<void> | null; error: string | null; now(): number };
const active = new Set<Active>();
async function save(entry: Active): Promise<void> {
  if (entry.saving) return entry.saving;
  entry.saving = (async () => {
    try {
      const generation = await entry.generation;
      if (!active.has(entry)) return;
      do {
        const batch = entry.collector.batch(generation);
        await recordValue(recordsApi().writeKeyboard(batch));
        if (!active.has(entry)) return;
        entry.collector.acknowledge();
        if (batch.record.status !== 'running') { active.delete(entry); recordsChanged(); break; }
      } while (entry.collector.record.status !== 'running');
      entry.error = null; announceRecording('키보드 집계가 이 PC에 저장되었습니다.');
    } catch (error) {
      if (!active.has(entry)) return;
      entry.error = error instanceof Error ? error.message : String(error);
      entry.generation = recordValue(recordsApi().generation());
      void entry.generation.catch(() => {});
      announceRecording('키보드 집계 저장 실패'); throw error;
    } finally { entry.saving = null; }
  })();
  return entry.saving;
}
function finishKeyboard(entry: Active) {
  clearInterval(entry.timer);
  entry.collector.finish(entry.now());
}
registerRecorder({
  retry: () => Promise.all([...active].map(save)).then(() => {}),
  finish: () => active.forEach(finishKeyboard),
  discard: () => { active.forEach(finishKeyboard); active.clear(); },
  error: () => [...active].find(entry => entry.error)?.error ?? null,
  isRunning: id => [...active].some(({ collector: { record } }) => record.id === id && record.status === 'running'),
});
export function beginKeyboardRecording() {
  const noop = { press: () => {}, quality: () => {}, finish: () => {} };
  if (!window.motiRecords) { announceRecording('기록은 Moti 앱에서만 저장됩니다. 현재 측정은 저장되지 않습니다.'); return noop; }
  const epoch = Date.now(), start = performance.now(), now = () => Math.round(epoch + performance.now() - start);
  const collector = new KeyboardCollector({ id: crypto.randomUUID(), startedAt: epoch, updatedAt: epoch,
    offsetMinutes: new Date(epoch).getTimezoneOffset(), status: 'running',
    policyVersion: `${ANSI_QWERTY_TOUCH_POLICY_V1.id}:${ANSI_QWERTY_TOUCH_POLICY_V1.version}`,
    recognitionVersion: 'hands-camera-manual-v3', nearbyCredit: 70, total: 0 });
  const generation = recordValue(recordsApi().generation()); void generation.catch(() => {});
  const entry: Active = { collector, generation, saving: null, error: null, now,
    timer: setInterval(() => { collector.touch(now()); void save(entry).catch(() => {}); }, 5000) };
  active.add(entry); announceRecording('키보드 집계 저장 중');
  return { press: (result: KeyboardLiveResult) => { if (active.has(entry)) collector.press(result, now()); },
    quality: (quality: KeyboardInputQuality) => { if (active.has(entry) && collector.record.status === 'running') collector.record.quality = quality; },
    finish: () => { finishKeyboard(entry); void save(entry).catch(() => {}); } };
}
