import { useCallback, useMemo } from 'react';
import { statusOf } from '../dashboard/useDashboardData';
import { recordsApi, recordValue } from '../records/api';
import { useRecordQuery } from '../records/useRecordQuery';
import { buildStatistics, statisticsRange } from './period';
import type { PeriodDays } from './period';

/** Loads the three sources for both periods at once; tabs never reload. period.ts does all calculation. */
export function useStatisticsData(end: string, days: PeriodDays) {
  const { from, to } = statisticsRange(end, days);

  const loadPosture = useCallback(async () => recordValue(recordsApi().statistics({ from, to })), [from, to]);
  const loadEye = useCallback(async () => recordValue(recordsApi().eyeStatistics({ from, to })), [from, to]);
  const loadKeyboard = useCallback(async () => recordValue(recordsApi().keyboardStatistics({ from, to })), [from, to]);

  const key = `${from}:${to}`;
  const posture = useRecordQuery('statistics-posture:' + key, loadPosture);
  const eye = useRecordQuery('statistics-eye:' + key, loadEye);
  const keyboard = useRecordQuery('statistics-keyboard:' + key, loadKeyboard);

  const summary = useMemo(
    () => buildStatistics({ end, days, posture: posture.data, eye: eye.data, keyboard: keyboard.data }),
    [end, days, posture.data, eye.data, keyboard.data],
  );
  return {
    summary,
    keyboard: keyboard.data ?? [],
    status: { posture: statusOf(posture), eye: statusOf(eye), keyboard: statusOf(keyboard) },
    retrySource: { posture: posture.retry, eye: eye.retry, keyboard: keyboard.retry },
    retry: () => { posture.retry(); eye.retry(); keyboard.retry(); },
  };
}
