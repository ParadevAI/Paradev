/** Failed with no data yet. Stays true while a refetch is pending, unlike `isError`. */
export const neverLoaded = (query: {
	data: unknown;
	errorUpdateCount: number;
}) => query.data === undefined && query.errorUpdateCount > 0;
