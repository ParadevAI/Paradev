import type { UseQueryResult } from "@tanstack/react-query";

export type QueryAnswer = "loading" | "failed" | "answered";

type AnsweringQuery = Pick<UseQueryResult, "isLoading" | "isLoadingError">;

/** Only "answered" may say "empty". A failed refetch keeps the answer it had. */
export function queryAnswer(queries: readonly AnsweringQuery[]): QueryAnswer {
	if (queries.some((query) => query.isLoading)) return "loading";
	if (queries.some((query) => query.isLoadingError)) return "failed";
	return "answered";
}
