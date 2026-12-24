import type { SourceStatus } from './SourceState';

export const statusOf = (query: { loading: boolean; error: string | null }): SourceStatus =>
  query.loading ? 'loading' : query.error ? 'error' : 'ready';
