import type { ChatTransport } from "@superset/chat/client";
import { type Query, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";

const LIVENESS_KEY = "acp-chat-session";
const LAUNCH_RECHECK_MS = 1_000;

function livenessKey(
	sessionId: string | null,
	hostUrl: string,
	connection: unknown,
) {
	return [LIVENESS_KEY, sessionId, hostUrl, connection];
}

function isOpenCheckOn(hostUrl: string) {
	return (query: Query) =>
		query.queryKey[0] === LIVENESS_KEY &&
		query.queryKey[2] === hostUrl &&
		query.getObserversCount() > 0;
}

export function useChatSessionChecksFailing(hostUrl: string): {
	failing: boolean;
	retry: () => void;
} {
	const queryClient = useQueryClient();
	const cache = queryClient.getQueryCache();
	const failing = useSyncExternalStore(
		useCallback((onChange) => cache.subscribe(onChange), [cache]),
		() =>
			cache
				.findAll({ predicate: isOpenCheckOn(hostUrl) })
				.some((query) => query.state.status === "error"),
	);
	const retry = useCallback(
		() =>
			void queryClient.refetchQueries({ predicate: isOpenCheckOn(hostUrl) }),
		[queryClient, hostUrl],
	);
	return { failing, retry };
}

export function useChatSessionLiveness({
	hostUrl,
	sessionId,
	transport,
	launching = false,
	launchRecheckMs = LAUNCH_RECHECK_MS,
}: {
	hostUrl: string;
	sessionId: string | null;
	transport: Pick<ChatTransport, "getSession">;
	launching?: boolean;
	launchRecheckMs?: number;
}) {
	const bus = useMemo(() => getHostEventBus(hostUrl), [hostUrl]);
	useEffect(() => bus.retain(), [bus]);
	const connection = useSyncExternalStore(
		useCallback((onChange) => bus.subscribeConnectionStatus(onChange), [bus]),
		() => bus.getConnectionStatus(),
	);
	const enabled = sessionId !== null && connection.state === "open";
	const request = useMemo(
		() => ({
			queryKey: livenessKey(sessionId, hostUrl, connection),
			networkMode: "always" as const,
			queryFn: () => transport.getSession({ sessionId: sessionId as string }),
		}),
		[sessionId, hostUrl, connection, transport],
	);
	const query = useQuery({
		...request,
		enabled,
		staleTime: 5_000,
		refetchOnMount: "always",
		refetchInterval: (query) => {
			if (query.state.status === "error") return 2_000;
			return launching && query.state.data?.session === null
				? launchRecheckMs
				: false;
		},
		refetchIntervalInBackground: true,
	});

	const queryClient = useQueryClient();
	const read = useCallback(
		() => queryClient.fetchQuery({ ...request, staleTime: 0 }),
		[queryClient, request],
	);

	const checking =
		sessionId !== null && (connection.state !== "open" || !query.isSuccess);
	return {
		stored: checking ? undefined : query.data,
		checking,
		checkedAt: query.dataUpdatedAt,
		read: enabled ? read : undefined,
	};
}
