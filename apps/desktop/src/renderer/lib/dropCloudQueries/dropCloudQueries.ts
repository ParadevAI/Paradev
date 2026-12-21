import { CLOUD_QUERY_KEY_ROOT } from "@superset/cloud-client";
import type { QueryClient } from "@tanstack/react-query";
import { CLOUD_TRPC_ROUTER_ROOTS } from "renderer/lib/cloud-trpc";

const CLOUD_ROUTERS = new Set<string>(CLOUD_TRPC_ROUTER_ROOTS);

export function dropCloudQueries(queryClient: QueryClient): void {
	queryClient.removeQueries({
		predicate: (query) => {
			const [head, second] = query.queryKey;
			if (Array.isArray(head)) {
				return typeof head[0] === "string" && CLOUD_ROUTERS.has(head[0]);
			}
			return (
				head === CLOUD_QUERY_KEY_ROOT &&
				typeof second === "string" &&
				CLOUD_ROUTERS.has(second)
			);
		},
	});
}
