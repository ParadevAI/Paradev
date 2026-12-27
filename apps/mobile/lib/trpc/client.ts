import type { AppRouter } from "@superset/trpc";
import {
	createTRPCProxyClient,
	httpBatchLink,
	httpLink,
	splitLink,
} from "@trpc/client";
import * as Application from "expo-application";
import superjson from "superjson";
import { getJwt } from "../auth/client";
import { sessionFetch, sessionHeaders } from "../auth/sessionTransport";
import { env } from "../env";
import { transportRetryLink } from "../errors";
import { timedFetch } from "./utils/timedFetch";

const clientVersionHeader = `mobile/${Application.nativeApplicationVersion ?? "0.0.0"}`;

const shared = {
	url: `${env.EXPO_PUBLIC_API_URL}/api/trpc`,
	fetch: __DEV__ ? timedFetch(sessionFetch) : sessionFetch,
	async headers() {
		const headers = await sessionHeaders();
		const jwt = await getJwt(headers.Cookie ?? "");
		return {
			"x-superset-client": clientVersionHeader,
			...headers,
			...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
		};
	},
	transformer: superjson,
};

export const apiClient = createTRPCProxyClient<AppRouter>({
	links: [
		transportRetryLink(),
		// A batch answers only when its slowest call does.
		splitLink({
			condition: (op) => op.context.skipBatch === true,
			true: httpLink(shared),
			false: httpBatchLink(shared),
		}),
	],
});
