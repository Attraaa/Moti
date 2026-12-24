import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CalendarDays, ChevronDown, ClipboardList, LoaderCircle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { MAX_REVIEW_DAYS } from '../../../database/localReview';
import Page from '../components/layout/Page';
import { SourceError } from '../features/dashboard/SourceState';
import { longDate, monthDayText } from '../features/dashboard/format';
import { pastDateOrNull, shiftDate } from '../features/dashboard/summary';
import CalendarPopover from '../features/history/CalendarPopover';
import { todayDateKey } from '../features/records/views';
import { inputRows } from '../features/review/input';
import { buildReview } from '../features/review/review';
import ReviewCards, { BotMessage } from '../features/review/ReviewCards';
import { buildReviewResult } from '../features/review/reviewResult';
import { useReviewInput } from '../features/review/useReviewInput';
import { readBaseCva, subscribeBaseCva } from '../features/settings/preferences';
import { rangeText } from '../features/statistics/text';

const DOTS = { upper: 'bg-mode-upper', eye: 'bg-mode-eye', keyboard: 'bg-mode-keyboard' };

/**
 * 총평 (Slack layout, 2026-12-01): the review arrives as the app's message, and the records it was written from sit where
 * Slack has its message box with the day range (a month calendar opens above it, 1–7 days). Choosing days shows their
 * review at once.
 */
export default function Review() {
  const today = todayDateKey();
  const [params, setParams] = useSearchParams();
  const from = pastDateOrNull(params.get('date'), today) ?? today;
  const end = pastDateOrNull(params.get('to'), today);
  const to = end && end >= from && end <= shiftDate(from, MAX_REVIEW_DAYS - 1) ? end : from;
  const [rangeStart, setRangeStart] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState(false);
  const [picking, setPicking] = useState(false);
  const choosingEnd = rangeStart === from && from === to;
  const { input, days, sources, loading, failed, retry } = useReviewInput(from, to);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const baseCva = useSyncExternalStore(subscribeBaseCva, () => readBaseCva(), () => readBaseCva());
  const review = useMemo(() => input && buildReview(input), [input]);
  const result = useMemo(() => sources && buildReviewResult({ ...sources, baseCva }), [sources, baseCva]);
  const selectedDates = from === to ? longDate(from) : `${monthDayText(from)} ~ ${monthDayText(to)}`;

  const chooseDate = (next: string) => {
    const [start, finish] = choosingEnd ? [from, next].sort() : [next, next];
    if (finish > shiftDate(start, MAX_REVIEW_DAYS - 1)) {
      setRangeError(true);
      return;
    }
    setRangeStart(choosingEnd ? null : next);
    setRangeError(false);
    if (choosingEnd) { setPicking(false); pickerButton.current?.focus(); }
    if (start !== from || finish !== to) setParams(start === finish ? { date: start } : { date: start, to: finish }, { replace: true });
  };

  const composer = <div className="relative mx-4 mb-3.5 mt-2.5">
    {picking && <CalendarPopover label="총평 날짜 고르기" from={from} to={to} today={today} trigger={pickerButton}
      className="bottom-full left-0 mb-2" onSelect={chooseDate} onClose={() => setPicking(false)}
      footer={<>
        <p role={rangeError ? 'alert' : undefined} className={`text-xs ${rangeError ? 'font-bold text-danger-text' : 'text-muted'}`}>
          {rangeError ? '최대 7일까지 선택할 수 있어요.' : choosingEnd
            ? '종료일을 고르면 그 기간의 총평을 보여 드려요.'
            : '두 날짜를 선택하면 최대 7일까지 함께 볼 수 있어요.'}
        </p>
        <button type="button" className="ui-btn is-sm" onClick={() => { setPicking(false); pickerButton.current?.focus(); }}>닫기</button>
      </>} />}
    <section aria-label="선택한 날짜의 측정 기록" className="overflow-hidden rounded-[10px] border border-border-strong bg-surface">
      <div className="max-h-40 space-y-2 overflow-y-auto px-3 py-2.5">
        <h2 className="text-[12.5px] font-extrabold text-heading">{`측정 기록 · ${selectedDates}`}</h2>
        {loading ? <p role="status" className="flex items-center gap-2 text-sm text-muted"><LoaderCircle size={15} aria-hidden="true" className="motion-safe:animate-spin" />기록 불러오는 중</p>
          : failed ? <SourceError onRetry={retry} />
          : days.length ? days.map(day => (
            <div key={day.date} className="space-y-1">
              {from !== to && <h3 className="text-xs font-bold text-muted">{longDate(day.date)}</h3>}
              <ul className="space-y-1">
                {inputRows(day).map(row => (
                  <li key={row.mode} className="flex gap-2 text-[13px] text-heading">
                    <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOTS[row.mode]}`} />
                    <span><span className="font-bold">{row.name}</span>{` · ${row.text}`}</span>
                  </li>
                ))}
              </ul>
            </div>
          )) : <p className="text-sm text-muted">{from === to ? '이 날짜에 측정한 기록이 없어요.' : '선택한 기간에 측정한 기록이 없어요.'}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border bg-surface-muted px-2 py-1.5">
        <button ref={pickerButton} type="button" className="ui-btn" aria-expanded={picking} aria-haspopup="dialog" onClick={() => setPicking(open => !open)}>
          <CalendarDays size={15} />{selectedDates}<ChevronDown size={14} className="text-muted" />
        </button>
      </div>
    </section>
  </div>;

  return (
    <Page title="총평" icon={<ClipboardList size={17} />} foot={composer}>
      <div className="flex min-h-full flex-col justify-end">
        <div className="ui-divider"><span>{selectedDates}</span></div>
        {review && result
          ? <ReviewCards key={`${from}:${to}`} review={review} result={result} title={from === to ? monthDayText(from) : rangeText(from, to)} />
          : !loading && !failed && <BotMessage label="안내">
            <p className="text-[13.5px] text-heading">측정한 날짜를 아래에서 고르면 그날의 총평을 보여 드려요. 최대 7일까지 함께 볼 수 있어요.</p>
          </BotMessage>}
      </div>
    </Page>
  );
}
