import type { ReviewRequest } from '../../../../database/localReview.ts';
import { buildRangeReviewPlan } from './rangeReviewFacts.ts';
import { reviewAdvice } from './reviewAdvice.ts';
import { buildReviewPlan } from './reviewFacts.ts';
import type { ReviewPlan } from './reviewFacts.ts';

export type Review = Omit<ReviewPlan, 'focus' | 'evidence'>;

/** The 총평 text of one day or a range. Fixed rules write it; the overall paragraph ends with its reason and one habit to try. */
export function buildReview(input: ReviewRequest): Review {
  const [plan, date] = 'days' in input ? [buildRangeReviewPlan(input), input.to] : [buildReviewPlan(input), input.date];
  const { focus, evidence, overall, ...rest } = plan;
  const reason = overall.text.includes(evidence) ? '' : evidence;
  return { ...rest, overall: { ...overall, text: [overall.text, reason, reviewAdvice(focus, date)].filter(Boolean).join(' ') } };
}
