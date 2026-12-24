import { EyeRecorder } from '../../../../database/eyeRecorder';
import type { EyeSample } from '../../../../database/eyeRecorder';
import { emptyEyeTotals } from '../../../../database/eye';
import { recordsApi, recordValue } from '../records/api';
import { registerRecorder, announceRecording } from '../records/recording';
import { recordsChanged } from '../records/refresh';
import { eyePolicyVersion } from './eyePolicy';
import type { EyeSensitivity } from './eyePolicy';

type Active = { collector: EyeRecorder; generation: Promise<number>; timer: ReturnType<typeof setInterval>;
  saving: Promise<void> | null; error: string | null };
const active = new Set<Active>();
async function save(entry: Active): Promise<void> {
  if (entry.saving) return entry.saving;
  entry.saving = (async () => {
    try {
      const generation = await entry.generation;
      if (!active.has(entry)) return;
      do {
        const batch = entry.collector.batch(generation);
        if (!batch) break;
        await recordValue(recordsApi().writeEye(batch));
        if (!active.has(entry)) return;
        entry.collector.acknowledge();
        if (batch.record.status !== 'running') { active.delete(entry); recordsChanged(); break; }
      } while (entry.collector.record.status !== 'running' || entry.collector.hasPending);
      entry.error = null; announceRecording('안구 기록이 이 PC에 저장되었습니다.');
    } catch (error) {
      if (!active.has(entry)) return;
      entry.error = error instanceof Error ? error.message : String(error);
      entry.generation = recordValue(recordsApi().generation());
      void entry.generation.catch(() => {});
      announceRecording('안구 기록 저장 실패'); throw error;
    } finally { entry.saving = null; }
  })();
  return entry.saving;
}
function finishEye(entry: Active) {
  clearInterval(entry.timer);
  entry.collector.finish(performance.now());
}
registerRecorder({
  retry: () => Promise.all([...active].map(save)).then(() => {}),
  finish: () => active.forEach(finishEye),
  discard: () => { active.forEach(finishEye); active.clear(); },
  error: () => [...active].find(entry => entry.error)?.error ?? null,
  isRunning: id => [...active].some(({ collector: { record } }) => record.id === id && record.status === 'running'),
});
export interface EyeSink { sample(at: number, value: EyeSample): void; rest(completed: number): void; finish(): void }
export function beginEyeRecording(sensitivity: EyeSensitivity = 'normal', id: string = crypto.randomUUID()): EyeSink {
  const noop = { sample: () => {}, rest: () => {}, finish: () => {} };
  if (!window.motiRecords) {
    announceRecording('기록은 Moti 앱에서만 저장됩니다. 현재 측정은 저장되지 않습니다.');
    return noop;
  }
  const epoch = Date.now(), at = performance.now();
  const collector = new EyeRecorder({ ...emptyEyeTotals(), id, mode: 'eye',
    startedAt: epoch, updatedAt: epoch, offsetMinutes: new Date(epoch).getTimezoneOffset(), policyVersion: eyePolicyVersion(sensitivity), status: 'running' }, at);
  const generation = recordValue(recordsApi().generation()); void generation.catch(() => {});
  const entry: Active = { collector, generation, saving: null, error: null,
    timer: setInterval(() => { collector.advance(performance.now()); void save(entry).catch(() => {}); }, 1000) };
  active.add(entry); announceRecording('안구 기록 저장 중');
  return {
    sample: (at, value) => { if (active.has(entry)) collector.sample(at, value); },
    rest: completed => { if (active.has(entry)) collector.rest(performance.now(), completed); },
    finish: () => {
      if (!active.has(entry) || collector.record.status !== 'running') return;
      finishEye(entry); void save(entry).catch(() => {});
    },
  };
}
