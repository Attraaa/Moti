import { useCallback, useMemo } from 'react';
import { MAX_REVIEW_DAYS, type DailyReviewInput, type ReviewRequest } from '../../../../database/localReview.ts';
import { shiftDate } from '../dashboard/summary';
import { readNotificationPreferences } from '../notifications/preferences';
import { recordsApi, recordValue } from '../records/api';
import { loadDailyPosture, type NeckSession } from '../records/dailyPostureReview';
import { useRecordQuery } from '../records/useRecordQuery';
import { buildDailyReviewInput, keyboardCounts } from './input';
import { USUAL_DAYS, type ResultSources } from './reviewResult';

/** The records behind the 총평 of one day or a range: `input` for its text (review.ts), `sources` for its table and curve. */
export function useReviewInput(from: string, to: string) {
  const load = useCallback(async ({ signal }: { signal: AbortSignal }) => {
    const dates: string[] = [];
    for (let date = from; date <= to; date = shiftDate(date, 1)) {
      dates.push(date);
      if (dates.length > MAX_REVIEW_DAYS) throw new Error('총평 기간은 최대 7일까지 선택할 수 있어요.');
    }
    const api = recordsApi();
    // The result table compares the chosen days with the week before them.
    const around = { from: shiftDate(from, -USUAL_DAYS), to };
    const [posture, eye, keyboard] = await Promise.all([
      recordValue(api.statistics(around)), recordValue(api.eyeStatistics(around)), recordValue(api.keyboardStatistics({ from, to })),
    ]);
    const days: DailyReviewInput[] = [];
    const sessions: NeckSession[] = [];
    for (const date of dates) {
      const loaded = await loadDailyPosture(date, posture);
      signal.throwIfAborted();
      const day = buildDailyReviewInput(date, loaded.review, eye, keyboard);
      if (day) days.push(day);
      sessions.push(...loaded.sessions);
    }
    return { days, sessions, posture, eye, keyboard: keyboardCounts(keyboard, new Set(dates)) };
  }, [from, to]);
  const review = useRecordQuery(`review:${from}:${to}`, load);
  const days = useMemo(() => review.data?.days ?? [], [review.data]);
  // Records for the result table. The page adds 기준 CVA when it draws them, so a change in 환경설정 shows at once.
  const sources = useMemo<ResultSources | null>(() => review.data?.days.length
    ? { from, ...review.data, alert: readNotificationPreferences().scoreThreshold } : null, [from, review.data]);
  // Each day's mean and exact late change already include its whole timeline. A range leaves out the five-minute parts.
  const input = useMemo<ReviewRequest | null>(() => !days.length ? null : from === to ? days[0] : { from, to,
    days: days.map(day => ({ ...day, posture: day.posture && { ...day.posture,
      scores: day.posture.scores.map(score => ({ ...score, periods: [] })),
    } })),
  }, [from, to, days]);
  return { input, days, sources, loading: review.loading, failed: !!review.error, retry: review.retry };
}
