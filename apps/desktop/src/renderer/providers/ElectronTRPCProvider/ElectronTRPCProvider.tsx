import {
	CLOUD_QUERY_KEY_ROOT,
	CloudClientProvider,
} from "@superset/cloud-client";
import {
	defaultShouldDehydrateQuery,
	focusManager,
	QueryClient,
} from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";
import {
	CLOUD_TRPC_ROUTER_ROOTS,
	cloudTrpc,
	cloudTrpcClient,
} from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	hostServiceQueryRetry,
	hostServiceQueryRetryDelay,
} from "renderer/lib/host-service-client";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import { electronReactClient } from "../../lib/trpc-client";
import { createIdbQueryPersister } from "./utils/createIdbQueryPersister";
import { isPersistedQuery } from "./utils/isPersistedQuery";

// In Electron, blurring the BrowserWindow keeps document.visibilityState
// "visible", so React Query's default visibilitychange listener never fires.
// Wire window focus/blur instead so refetchOnWindowFocus actually works.
// focusManager is a module-global singleton — this covers every query client
// in the renderer.
focusManager.setEventListener((handleFocus) => {
	const onFocus = () => handleFocus(true);
	const onBlur = () => handleFocus(false);
	window.addEventListener("focus", onFocus);
	window.addEventListener("blur", onBlur);
	return () => {
		window.removeEventListener("focus", onFocus);
		window.removeEventListener("blur", onBlur);
	};
});

// Bump when query response shapes change — invalidates the persisted cache.
const PERSIST_BUSTER = "v3";

const PERSIST_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Shared QueryClient for tRPC hooks and router loaders
const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			networkMode: "always",
			// Bounded, backoff-delayed retries for connection-level failures only
			// (e.g. a host-service restart) — see hostServiceQueryRetry. Anything
			// else, including real application errors, still fails on attempt one.
			retry: hostServiceQueryRetry,
			retryDelay: hostServiceQueryRetryDelay,
		},
		mutations: {
			networkMode: "always",
			retry: false,
		},
	},
});

// Cloud reads default to 30s freshness; per-site options still override.
// Scoped per router root so electron IPC queries keep staleTime 0.
for (const root of CLOUD_TRPC_ROUTER_ROOTS) {
	queryClient.setQueryDefaults([[root]], { staleTime: 30_000 });
	queryClient.setQueryDefaults([CLOUD_QUERY_KEY_ROOT, root], {
		staleTime: 30_000,
	});
}

const persister = createIdbQueryPersister({
	key: "superset-rq-cache-v3",
	legacyKeys: ["superset-rq-cache"],
	storage: { get, set, del },
	throttleMs: 10_000,
	onError: reportRendererError,
});

// A restored query with no observer is collected after the default five
// minutes, which would drop the counts before Pages is first opened.
queryClient.setQueryDefaults([["page", "counts"]], {
	gcTime: PERSIST_MAX_AGE_MS,
});

export function ElectronTRPCProvider({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<electronTrpc.Provider
			client={electronReactClient}
			queryClient={queryClient}
		>
			<cloudTrpc.Provider client={cloudTrpcClient} queryClient={queryClient}>
				<PersistQueryClientProvider
					client={queryClient}
					persistOptions={{
						persister,
						maxAge: PERSIST_MAX_AGE_MS,
						buster: PERSIST_BUSTER,
						dehydrateOptions: {
							shouldDehydrateQuery: (query) =>
								defaultShouldDehydrateQuery(query) &&
								isPersistedQuery({
									queryKey: query.queryKey,
									meta: query.meta,
									dataUpdatedAt: query.state.dataUpdatedAt,
									now: Date.now(),
									maxAgeMs: PERSIST_MAX_AGE_MS,
								}),
						},
					}}
				>
					<CloudClientProvider client={cloudTrpcClient}>
						{children}
					</CloudClientProvider>
				</PersistQueryClientProvider>
			</cloudTrpc.Provider>
		</electronTrpc.Provider>
	);
}

// Export for router context
export { queryClient as electronQueryClient };
