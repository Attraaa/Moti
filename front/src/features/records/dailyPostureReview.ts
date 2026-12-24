import type { RecordDetail, StatisticsRow } from '../../../../database/contracts.ts';
import type { DailyPostureReview, DailyPostureScore, ScorePeriod } from '../../../../database/localReview.ts';
import { recordsApi, recordValue } from './api.ts';
import type { DailyTimelineSession } from './reviewSession.ts';

const MINUTE = 60_000;
const WINDOW = 5 * MINUTE;
type Metric = DailyPostureScore['metric'];
type Span = { start: number; end: number };
type Sample = Span & { mean: number; valid: number };
type Track = { id: string; metric: Metric; policy: string; samples: Sample[]; untimed: Sample | null } & Span;

const round = (n: number, decimals: number) => Number(n.toFixed(decimals));
const minute = (ms: number) => round(ms / MINUTE, 6);

function sessionId(recordId: string) {
  return recordId.replace(/^camera:[a-z\d-]+:/i, '').replace(/:(turtle|balance)$/, '');
}

function timelineTracks(session: DailyTimelineSession): Track[] {
  const { id, startedAt: start, endedAt: end, scorePolicyVersions } = session;
  const side: Metric = scorePolicyVersions.shoulder.startsWith('upper-body-balance-') ? 'balance' : 'shoulder';
  return (['neck', 'shoulder'] as const).map(key => {
    const ms = key === 'neck' ? 'neckValidMs' : 'shoulderValidMs';
    const samples = session.points.flatMap(point => {
      const at = start + (point.second - 1) * 1000;
      const until = Math.min(at + 1000, end);
      const mean = point[key];
      return mean === null || until <= at ? [] : [{ start: at, end: until, mean, valid: point[ms] }];
    });
    const part = session[key];
    const untimed = !session.points.length && part.meanPoints !== null
      ? { start, end, mean: part.meanPoints, valid: part.validMs } : null;
    return { id, start, end, metric: key === 'neck' ? key : side, policy: scorePolicyVersions[key], samples, untimed };
  });
}

function minuteTrack({ record, buckets }: RecordDetail): Track {
  const { id, startedAt: start, updatedAt: end, mode, scorePolicyVersion: policy } = record;
  const samples = buckets.flatMap(bucket => {
    if (bucket.validMs <= 0) return [];
    return [{ start: Math.max(bucket.minute, start), end: Math.min(bucket.minute + MINUTE, end),
      mean: bucket.scoreTimeSum / bucket.validMs, valid: bucket.validMs }];
  });
  return { id: sessionId(id), start, end, metric: mode === 'balance' ? 'balance' : 'neck', policy, samples, untimed: null };
}

type Totals = { weighted: number; valid: number };
const totals = (): Totals => ({ weighted: 0, valid: 0 });
const add = (target: Totals, score: number, valid: number) => { target.weighted += score * valid; target.valid += valid; };
function result(t: Totals, duration: number): ScorePeriod | null {
  const validMinutes = minute(Math.min(t.valid, duration));
  return validMinutes > 0 ? { mean: round(Math.min(100, Math.max(0, t.weighted / t.valid)), 1), validMinutes } : null;
}

/** The day clock counts elapsed time during measurements, skipping the time between them. */
function measurementClock(tracks: Track[], from: number, to: number) {
  const windows: (Span & { elapsed: number })[] = [];
  let duration = 0;
  for (const t of [...tracks].sort((a, b) => a.start - b.start)) {
    const start = Math.max(t.start, from), end = Math.min(t.end, to);
    const previous = windows.at(-1);
    if (previous && start <= previous.end) {
      duration += Math.max(0, end - previous.end);
      previous.end = Math.max(previous.end, end);
    } else {
      windows.push({ start, end, elapsed: duration });
      duration += end - start;
    }
  }
  const elapsedAt = (at: number) => {
    let low = 0, high = windows.length - 1;
    while (low <= high) {
      const middle = (low + high) >>> 1, window = windows[middle];
      if (at < window.start) high = middle - 1;
      else if (at > window.end) low = middle + 1;
      else return window.elapsed + at - window.start;
    }
    throw new Error('측정 시간 범위가 올바르지 않습니다.');
  };
  return { duration, elapsedAt };
}

/** A session's second-by-second timeline replaces its minute buckets. */
function dayTracks(timelines: DailyTimelineSession[], records: RecordDetail[], from: number, to: number) {
  const trackKey = (t: Track) => `${t.id}:${t.metric}`;
  const tracksById = new Map(records.map(minuteTrack).map(t => [trackKey(t), t]));
  for (const t of timelines.flatMap(timelineTracks)) {
    if (t.samples.length || !tracksById.has(trackKey(t))) tracksById.set(trackKey(t), t);
  }
  return [...tracksById.values()].filter(t => Math.min(t.end, to) > Math.max(t.start, from));
}

/** Score × valid time of one five-minute bin; `minute` is the bin start counted from the session start. */
export interface SessionBin { minute: number; weighted: number; valid: number }
export interface NeckSession { id: string; policy: string; bins: SessionBin[] }

/**
 * Neck score of each session by time since that session started (총평 curve). Bins keep raw totals so a session
 * that runs past midnight joins its other day by id.
 */
function neckSessions(tracks: Track[], from: number, to: number): NeckSession[] {
  return tracks.filter(t => t.metric === 'neck').flatMap(track => {
    const bins = new Map<number, SessionBin>();
    for (const sample of track.samples) {
      const start = Math.max(sample.start, from), end = Math.min(sample.end, to);
      const ratio = Math.min(1, sample.valid / (sample.end - sample.start));
      for (let at = start; at < end;) {
        const index = Math.floor((at - track.start) / WINDOW), next = Math.min(end, track.start + (index + 1) * WINDOW);
        const bin = bins.get(index) ?? { minute: index * WINDOW / MINUTE, weighted: 0, valid: 0 };
        bin.weighted += sample.mean * (next - at) * ratio;
        bin.valid += (next - at) * ratio;
        bins.set(index, bin);
        at = next;
      }
    }
    const filled = [...bins.values()].filter(bin => bin.valid > 0).sort((a, b) => a.minute - b.minute);
    return filled.length ? [{ id: track.id, policy: track.policy, bins: filled }] : [];
  });
}

export interface PostureDay { review: DailyPostureReview | null; sessions: NeckSession[] }
export function postureDay(timelines: DailyTimelineSession[], records: RecordDetail[], from: number, to: number): PostureDay {
  const tracks = dayTracks(timelines, records, from, to);
  return { review: summarizeTracks(tracks, from, to), sessions: neckSessions(tracks, from, to) };
}

export function summarizePostureDay(timelines: DailyTimelineSession[], records: RecordDetail[], from: number, to: number): DailyPostureReview | null {
  return summarizeTracks(dayTracks(timelines, records, from, to), from, to);
}

function summarizeTracks(tracks: Track[], from: number, to: number): DailyPostureReview | null {
  const { duration, elapsedAt } = measurementClock(tracks, from, to);
  if (duration <= 0) return null;
  const cutoff = Math.max(0, duration - 10 * MINUTE);
  const scores: DailyPostureScore[] = [];
  for (const metric of ['neck', 'balance', 'shoulder'] as const) {
    const measured = tracks.filter(t => t.metric === metric
      && (t.samples.some(sample => sample.end > from && sample.start < to)
        || (t.untimed && t.start >= from && t.end <= to)));
    const latest = measured.reduce<Track | undefined>((a, b) => !a || b.end > a.end ? b : a, undefined);
    if (!latest) continue;
    const mixedPolicy = measured.some(t => t.policy !== latest.policy);
    const bins = new Map<number, Totals>();
    const overall = totals(), before = totals(), last = totals();
    for (const track of measured.filter(t => t.policy === latest.policy)) {
      if (track.untimed) add(overall, track.untimed.mean, track.untimed.valid);
      for (const sample of track.samples) {
        const start = Math.max(sample.start, from), end = Math.min(sample.end, to);
        if (start >= end) continue;
        const fromMs = elapsedAt(start), toMs = elapsedAt(end);
        const ratio = Math.min(1, sample.valid / (sample.end - sample.start));
        add(overall, sample.mean, (toMs - fromMs) * ratio);
        if (mixedPolicy) continue;
        add(before, sample.mean, Math.max(0, Math.min(toMs, cutoff) - fromMs) * ratio);
        add(last, sample.mean, Math.max(0, toMs - Math.max(fromMs, cutoff)) * ratio);
        for (let at = fromMs; at < toMs;) {
          const index = Math.floor(at / WINDOW), next = Math.min(toMs, (index + 1) * WINDOW);
          const bin = bins.get(index) ?? totals();
          add(bin, sample.mean, (next - at) * ratio);
          bins.set(index, bin);
          at = next;
        }
      }
    }
    const average = result(overall, duration);
    if (!average) continue;
    const periods = [...bins].sort(([a], [b]) => a - b).flatMap(([index, t]) => {
      const start = index * WINDOW, end = Math.min(duration, start + WINDOW);
      const bin = result(t, end - start);
      return bin && bin.validMinutes > 0 ? [{ startMinute: minute(start), endMinute: minute(end), ...bin }] : [];
    });
    scores.push({ metric, policyVersion: latest.policy, ...average, beforeLastTen: result(before, cutoff),
      lastTen: result(last, duration - cutoff), periods });
  }
  return scores.length ? { sessions: new Set(tracks.map(t => t.id)).size, measuredMinutes: minute(duration), scores } : null;
}

/** `rows` are the posture statistics of a period that includes `date`; they name the sessions without a complete timeline. */
export async function loadDailyPosture(date: string, rows: StatisticsRow[]): Promise<PostureDay> {
  const midnight = new Date(`${date}T00:00:00`);
  const tomorrow = new Date(midnight);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const from = midnight.getTime(), to = tomorrow.getTime();
  const api = recordsApi();
  const timelines = await api.readPostureDay(from, to);
  const covered = new Set(timelines.flatMap(session => timelineTracks(session)
    .filter(t => t.samples.some(sample => sample.end > from && sample.start < to))
    .map(t => `${t.id}:${t.metric}`)));
  const ids = new Set(rows.filter(row => row.date === date).flatMap(row => {
    const metric = row.mode === 'balance' ? 'balance' : 'neck';
    return row.recordIds.filter(id => !covered.has(`${sessionId(id)}:${metric}`));
  }));
  const records = await Promise.all([...ids].map(id => recordValue(api.detail(id))));
  return postureDay(timelines, records, from, to);
}
