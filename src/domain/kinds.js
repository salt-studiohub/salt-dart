// What a task is for. Most tasks are plain work; review work gets a label so it is easy to spot and filter.
export const KINDS = {
  review: { label: 'Review', hint: 'Someone checks the work' },
  approval: { label: 'Approval', hint: 'Someone signs off' },
  changes: { label: 'Changes requested', short: 'Changes', hint: 'Fixes after a review' },
};
export const kindOf = (t) => (t && KINDS[t.kind] ? t.kind : '');
export const isReviewWork = (t) => !!kindOf(t);
export const cleanKind = (k) => (KINDS[k] ? k : '');
