import type { PostureSecond, PostureTimelineSink, PostureTimelineStart } from '../posture/scoreTimeline';
import { POSTURE_TIMELINE_BATCH_SIZE } from './postureTimelineContract';
import { recordsApi } from './api';
import { announceRecording, registerRecorder } from './recording';
import { recordsChanged } from './refresh';

type Entry = {
  session: PostureTimelineStart;
  pending: PostureSecond[];
  endedAt: number | null;
  error: string | null;
  saving: Promise<void> | null;
  started: boolean;
  flush?: (at: number) => void;
};

const active = new Set<Entry>();
const close = (entry: Entry, endedAt: number) => {
  entry.endedAt ??= Math.max(entry.session.startedAt, endedAt);
};

async function save(entry: Entry) {
  if (entry.saving) return entry.saving;
  entry.saving = Promise.resolve().then(async () => {
    try {
      while (active.has(entry) && (entry.pending.length || entry.endedAt !== null)) {
        const points = entry.pending.slice(0, POSTURE_TIMELINE_BATCH_SIZE);
        const endedAt = points.length === entry.pending.length ? entry.endedAt : null;
        if (points.length || entry.started) {
          await recordsApi().writePostureTimeline({ session: entry.session, points, endedAt });
          entry.started = true;
          entry.pending.splice(0, points.length);
        }
        if (endedAt !== null) { active.delete(entry); if (entry.started) recordsChanged(); }
      }
      if (entry.error) {
        entry.error = null;
        announceRecording('상체 초 단위 기록을 이 PC에 저장했습니다.');
      }
    } catch (error) {
      if (!active.has(entry)) return;
      entry.error = '상체 초 단위 기록을 이 PC에 저장할 수 없습니다.';
      announceRecording(entry.error);
      throw error;
    } finally {
      entry.saving = null;
    }
  });
  return entry.saving;
}

registerRecorder({
  retry: async () => { await Promise.all([...active].map(save)); },
  finish: () => { for (const entry of active) { if (entry.endedAt === null) entry.flush?.(performance.now()); close(entry, Date.now()); } },
  discard: () => active.clear(),
  error: () => [...active].find(entry => entry.error)?.error ?? null,
});

export function beginPostureTimeline(session: PostureTimelineStart): PostureTimelineSink & { onStop(flush: (at: number) => void): void } {
  if (!window.motiRecords) return { append: () => {}, finish: () => {}, onStop: () => {} };
  const entry: Entry = { session, pending: [], endedAt: null, error: null, saving: null, started: false };
  active.add(entry);
  return {
    onStop(flush) { entry.flush = flush; },
    append(points) {
      if (!points.length || !active.has(entry) || entry.endedAt !== null) return;
      for (const point of points) entry.pending.push(point);
      void save(entry).catch(() => {});
    },
    finish(endedAt) {
      if (!active.has(entry)) return;
      close(entry, endedAt);
      void save(entry).catch(() => {});
    },
  };
}
