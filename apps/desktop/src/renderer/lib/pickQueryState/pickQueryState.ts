import type { UseQueryResult } from "@tanstack/react-query";

type PickedQueryProp = "data" | "isError" | "isSuccess";

/**
 * The props `pickQueryState` reads. Pass them as each query's
 * `notifyOnChangeProps`, or useQueries tracks every read on every query's
 * observer and one combine over N queries makes N² calls.
 */
export const PICKED_QUERY_PROPS: PickedQueryProp[] = [
	"data",
	"isError",
	"isSuccess",
];

/**
 * A `useQueries` `combine` that keeps only what a fan-out reads. Without a
 * combine, every fetch start and end of any query re-renders the caller.
 */
export function pickQueryState<TData>(
	results: UseQueryResult<TData>[],
): Pick<UseQueryResult<TData>, PickedQueryProp>[] {
	return results.map(({ data, isError, isSuccess }) => ({
		data,
		isError,
		isSuccess,
	}));
}
