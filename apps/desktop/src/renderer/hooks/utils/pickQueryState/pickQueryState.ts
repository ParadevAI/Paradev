import type { UseQueryResult } from "@tanstack/react-query";

/**
 * A `useQueries` combine. Pass this function itself, never a wrapper: the
 * result keeps its identity until data or outcome changes, so a background
 * refetch does not re-render the caller.
 */
export function pickQueryState<TData>(results: UseQueryResult<TData>[]) {
	return results.map(({ data, isError, isSuccess }) => ({
		data,
		isError,
		isSuccess,
	}));
}
