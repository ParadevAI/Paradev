import type { ShareLoad } from "../../types";

interface LoadQuery {
	data: unknown;
	isError: boolean;
	refetch: () => unknown;
}

/** One answer for several queries: a cached answer still counts after a failed refetch. */
export function shareLoadOf(queries: LoadQuery[]): ShareLoad {
	const missing = queries.filter((query) => query.data === undefined);
	const failed = missing.filter((query) => query.isError);
	return {
		state: failed.length ? "failed" : missing.length ? "pending" : "ready",
		retry: () => {
			for (const query of failed) void query.refetch();
		},
	};
}
