import type {
	ChatTransport,
	SessionClient,
	StreamSocket,
} from "@superset/chat/client";
import {
	chatTransportFromTrpc,
	createSessionClient,
} from "@superset/chat/client";
import type { ChatRouter } from "@superset/chat-runtime";
import { useWorkspaceClient } from "@superset/workspace-client";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { useEffect, useMemo } from "react";
import {
	resolveHostServiceHeaders,
	resolveHostServiceWsToken,
	usesRelayJwt,
} from "renderer/lib/host-service-auth";
import { deferredSocket } from "./utils/deferredSocket";

export type ChatWiring = {
	transport: ChatTransport;
	streamBaseUrl: string;
	createSocket: (url: string) => StreamSocket;
};

/** The chat API of one host, which need not be the current workspace's. */
export function chatTransportFor(hostUrl: string): ChatTransport {
	return chatTransportFromTrpc(
		createTRPCClient<ChatRouter>({
			links: [
				httpBatchLink({
					url: `${hostUrl}/chat-v3/trpc`,
					headers: () => resolveHostServiceHeaders(hostUrl),
					// Chromium keeps a 410 as fresh forever, so a cached answer from an asleep box would replace every later load.
					fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }),
				}),
			],
		}),
	);
}

export function useChatWiring(): ChatWiring {
	const { hostUrl } = useWorkspaceClient();

	return useMemo(() => {
		const transport = chatTransportFor(hostUrl);
		const createSocket = (url: string): StreamSocket =>
			deferredSocket(resolveHostServiceWsToken(hostUrl), (token) => {
				if (!token && !usesRelayJwt(hostUrl)) return null;
				const wsUrl = new URL(url);
				wsUrl.protocol = wsUrl.protocol === "https:" ? "wss:" : "ws:";
				if (token) wsUrl.searchParams.set("token", token);
				return new WebSocket(wsUrl.toString());
			});
		return { transport, streamBaseUrl: `${hostUrl}/chat-v3`, createSocket };
	}, [hostUrl]);
}

export function createChatSessionClient(
	sessionId: string,
	wiring: ChatWiring,
): SessionClient {
	return createSessionClient({
		sessionId,
		transport: wiring.transport,
		streamBaseUrl: wiring.streamBaseUrl,
		createSocket: wiring.createSocket,
		nestedSubagents: true,
	});
}

export function useSessionClient(sessionId: string | null): {
	client: SessionClient | null;
	wiring: ChatWiring;
} {
	const wiring = useChatWiring();
	const client = useMemo(
		() => (sessionId ? createChatSessionClient(sessionId, wiring) : null),
		[sessionId, wiring],
	);

	useEffect(() => {
		return () => {
			client?.close();
		};
	}, [client]);

	return { client, wiring };
}
