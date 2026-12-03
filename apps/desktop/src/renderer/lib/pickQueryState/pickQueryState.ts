import type { UseQueryResult } from "@tanstack/react-query";

/**
 * A `useQueries` `combine` that keeps only what a fan-out reads. Without a
 * combine, every fetch start and end of any query re-renders the caller.
 */
export function pickQueryState<TData>(results: UseQueryResult<TData>[]) {
	return results.map(({ data, isError, isSuccess }) => ({
		data,
		isError,
		isSuccess,
	}));
}
