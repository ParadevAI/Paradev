import type { AppRouter } from "@superset/trpc";
import {
	createTRPCProxyClient,
	httpBatchLink,
	httpLink,
	splitLink,
} from "@trpc/client";
import { env } from "renderer/env.renderer";
import superjson from "superjson";
import { getCloudRequestHeaders } from "./cloudRequestContext";

const shared = {
	url: `${env.NEXT_PUBLIC_API_URL}/api/trpc`,
	transformer: superjson,
	headers: getCloudRequestHeaders,
};

/**
 * Imperative tRPC client for the API server (bearer-token auth). For
 * component data fetching use the `cloudTrpc` React Query hooks instead.
 */
export const apiTrpcClient = createTRPCProxyClient<AppRouter>({
	links: [
		// A batch answers only when its slowest call does.
		splitLink({
			condition: (op) => op.context.skipBatch === true,
			true: httpLink(shared),
			false: httpBatchLink(shared),
		}),
	],
});
