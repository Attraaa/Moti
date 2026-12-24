import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({ entryPoints: ['src/features/review/review.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { buildReview } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));

const recordedDay = {
  date: '2026-11-21',
  posture: { sessions: 3, measuredMinutes: 30, scores: [
    { metric: 'neck', mean: 82.7, validMinutes: 30,
      beforeLastTen: { mean: 90, validMinutes: 20 }, lastTen: { mean: 68, validMinutes: 10 },
      periods: [92, 91, 88, 89, 70, 66].map((mean, i) => ({ startMinute: i * 5, endMinute: (i + 1) * 5, mean, validMinutes: 5 })) },
    { metric: 'balance', mean: 82.3, validMinutes: 30,
      beforeLastTen: { mean: 82, validMinutes: 20 }, lastTen: { mean: 83, validMinutes: 10 }, periods: [] },
  ] },
  eye: { blinkRate: 14.2, validMinutes: 20 },
  keyboard: { score: 82.3, coverage: 71, consistency: 94, judged: 1240,
    frequentKeys: [{ code: 'KeyB', differentRate: 42 }, { code: 'KeyY', differentRate: 31 }, { code: 'KeyT', differentRate: 12 }] },
};
const occurrences = (text, part) => text.split(part).length - 1;

test('a day tells the decline of its last ten measured minutes once and ends with one habit to try', () => {
  const review = buildReview(recordedDay);
  assert.deepEqual(Object.keys(review).sort(), ['caution', 'goals', 'headline', 'overall', 'strengths', 'weaknesses']);
  assert.match(review.headline, /마지막 10분에 목 점수가 내려갔어요/);
  assert.match(review.overall.text, /11월 21일.*상체 자세 3회\(총 30분\), 타자 입력 판정 1,240회, 깜빡임 관찰 20분/);
  assert.match(review.overall.text, /마지막 10분에 목 점수는 평균 68점.*앞선 구간 평균 90점보다 22점 낮았어요/);
  assert.equal(occurrences(review.overall.text, '22점 낮았어요'), 1);
  assert.match(review.overall.text, /(턱이 앞으로 나오는지|목을 앞으로 내밀지 않아도).*보세요\.$/);
  assert.match(review.weaknesses[0], /22점 낮았어요/);
  assert.match(review.goals[0], /턱/);
  assert.equal(review.caution, null);
});

test('the same day always gives the same words and the habits take turns by date', () => {
  assert.deepEqual(buildReview(recordedDay), buildReview(structuredClone(recordedDay)));
  const habit = date => buildReview({ ...recordedDay, date }).overall.text.split('낮았어요. ')[1];
  assert.notEqual(habit('2026-11-21'), habit('2026-11-22'));
  assert.equal(habit('2026-11-21'), habit('2026-11-23'));
});

test('shallow, missing and small changes do not become claims about a trend', () => {
  const score = { ...recordedDay.posture.scores[0], validMinutes: 3,
    beforeLastTen: { mean: 90, validMinutes: 2.7 }, lastTen: { mean: 40, validMinutes: 0.3 }, periods: [] };
  const input = { ...recordedDay, posture: { ...recordedDay.posture, scores: [score] }, keyboard: null, eye: null };
  const short = buildReview(input);
  assert.doesNotMatch(short.headline + short.overall.text, /마지막 10분/);
  // Without a change to report, the paragraph names the observation its habit is based on.
  assert.match(short.overall.text, /기록했어요\. 유효 관찰 3분 동안 목 점수는 평균 82\.7점이었어요\. /);
  assert.match(short.strengths[0], /관찰 3분.*목 점수.*82.7점/);
  assert.doesNotMatch(short.strengths.join(' '), /회 측정|기록을 남겼/);
  assert.match(short.caution, /관찰량이 적어/);
  assert.match(short.goals[0], /관찰 3분.*82.7점.*턱/);
  assert.deepEqual(buildReview({ ...input, posture: { ...input.posture, scores: [{ ...score, lastTen: null }] } }).weaknesses, []);
  const stable = buildReview({ ...input, posture: { ...input.posture, scores: [recordedDay.posture.scores[1]] } });
  assert.match(stable.headline, /기록을 모았어요/);
  assert.match(stable.strengths[0], /좌우 균형 점수.*82.3점/);
});

test('a day with only blinking or typing reports what was observed without grading its frequency', () => {
  const blinking = buildReview({ date: recordedDay.date, posture: null, keyboard: null, eye: { blinkRate: 8, validMinutes: 4 } });
  assert.match(blinking.overall.text, /깜빡임을 4분 동안 관찰했어요.*깜빡임 기록을 다시 비교해 보세요/);
  assert.deepEqual(blinking.strengths, []);
  assert.deepEqual(blinking.weaknesses, []);
  assert.match(blinking.goals[0], /기록 비교/);
  assert.match(blinking.caution, /깜빡임 기록/);
  const typing = buildReview({ date: recordedDay.date, posture: null, eye: null, keyboard: recordedDay.keyboard });
  assert.match(typing.overall.text, /입력 1,240회에서 타자 훈련 점수는 평균 82.3점.*같은 키를 눌러 보는 연습/);
  assert.match(typing.weaknesses[0], /B 키 42%, Y 키 31%\)/);
});

test('a range tells a previous day from a previous measured day and gives the habit of the change it names', () => {
  const day = (date, mean, policyVersion = 'neck-v1') => ({
    date, eye: null, keyboard: null, posture: { sessions: 5, measuredMinutes: 15, scores: [
      { metric: 'neck', mean, validMinutes: 12, policyVersion, beforeLastTen: null, lastTen: null, periods: [] },
    ] },
  });
  const days = [day('2026-11-21', 90), day('2026-11-22', 70), day('2026-11-24', 62), day('2026-11-25', 100, 'neck-v2')];
  const review = buildReview({ from: '2026-11-21', to: '2026-11-25', days });
  assert.match(review.overall.text, /11월 21일~11월 25일 중 4일의 기록/);
  assert.match(review.overall.text, /11월 22일 목 점수는 70점으로, 전일 대비 \(90점\) 20점 내려갔어요\. .*보세요\.$/);
  assert.equal(occurrences(review.overall.text, '20점 내려갔어요'), 1);
  assert.match(review.goals[0], /20점 내려.*턱/);
  assert.match(review.strengths[0], /11월 21일.*90점/);
  // The new score policy of the last day is not compared with the old one.
  assert.doesNotMatch(JSON.stringify(review), /38점 올라|neck-v[12]/);
  assert.match(review.caution, /없는 1일/);
  const later = buildReview({ from: '2026-11-22', to: '2026-11-24', days: days.slice(1, 3) });
  assert.match(later.overall.text, /직전 측정일인 11월 22일 대비 \(70점\) 8점 내려/);
});
