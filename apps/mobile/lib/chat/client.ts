import type {
	ChatTransport,
	SessionClient,
	StreamSocket,
} from "@superset/chat/client";
import {
	chatTransportFromTrpc,
	createSessionClient,
} from "@superset/chat/client";
import { prefetchChatSession } from "@superset/chat/react";
import type { ChatRouter } from "@superset/chat-runtime";
import { createTRPCClient, httpLink } from "@trpc/client";
import { randomUUID } from "expo-crypto";
import { getJwt } from "../auth/client";
import { transportRetryLink } from "../errors";
import { getHostAuthToken } from "../host/client";
import {
	isSandboxHost,
	sandboxBearer,
	sandboxSocketToken,
} from "../sandbox-access";

// Hermes has no crypto.randomUUID, and the chat outbox mints prompt ids with it.
const scope = globalThis as { crypto?: { randomUUID?: () => string } };
scope.crypto ??= {};
scope.crypto.randomUUID ??= randomUUID;

export interface ChatHost {
	organizationId: string;
	machineId: string;
}

const transportCache = new Map<string, ChatTransport>();

/** Requests to a cloud box with no address yet wait; the chat gets a new client when the address comes. */
const unaddressedTransport = chatTransportFromTrpc(
	createTRPCClient<ChatRouter>({
		links: [httpLink({ url: "", fetch: () => new Promise(() => {}) })],
	}),
);

export function getChatTransport(hostUrl: string | null): ChatTransport {
	if (hostUrl === null) return unaddressedTransport;
	const cached = transportCache.get(hostUrl);
	if (cached) return cached;

	const client = createTRPCClient<ChatRouter>({
		links: [
			transportRetryLink(),
			httpLink({
				url: `${hostUrl}/chat-v3/trpc`,
				headers: async (): Promise<Record<string, string>> => {
					const bearer = await sandboxBearer(hostUrl, getJwt);
					return bearer ? { Authorization: `Bearer ${bearer}` } : {};
				},
			}),
		],
	});
	const transport = chatTransportFromTrpc(client);
	transportCache.set(hostUrl, transport);
	return transport;
}

async function signedStreamUrl(
	host: ChatHost,
	hostUrl: string | null,
	url: string,
): Promise<string> {
	if (hostUrl === null) return new Promise(() => {});
	const token = isSandboxHost(host.machineId)
		? await sandboxSocketToken(host.machineId, hostUrl)
		: await getHostAuthToken();
	const separator = url.includes("?") ? "&" : "?";
	return `${url.replace(/^http/, "ws")}${separator}token=${encodeURIComponent(token)}`;
}

/**
 * The shared client dials synchronously, but a relay JWT or a sandbox grant
 * is minted asynchronously and must be fresh on every redial. This socket
 * stands in until the signed URL exists, then forwards to the real one.
 */
function createDeferredSocket(
	host: ChatHost,
	hostUrl: string | null,
	url: string,
): StreamSocket {
	let inner: WebSocket | null = null;
	let closed = false;
	const socket: StreamSocket = {
		onopen: null,
		onmessage: null,
		onclose: null,
		onerror: null,
		close() {
			closed = true;
			inner?.close();
		},
	};
	const emit = (handler: StreamSocket["onopen"], event?: { data: unknown }) =>
		(handler as ((event?: { data: unknown }) => void) | null)?.(event);

	signedStreamUrl(host, hostUrl, url).then(
		(signed) => {
			if (closed) return;
			const ws = new WebSocket(signed);
			inner = ws;
			ws.onopen = () => emit(socket.onopen);
			ws.onmessage = (event) => emit(socket.onmessage, { data: event.data });
			ws.onerror = () => emit(socket.onerror);
			ws.onclose = () => emit(socket.onclose);
		},
		() => {
			if (!closed) emit(socket.onclose);
		},
	);
	return socket;
}

interface ChatSessionTarget {
	sessionId: string;
	host: ChatHost;
	/** Null while a cloud box has no address. */
	hostUrl: string | null;
}

export function createChatSessionClient(
	options: ChatSessionTarget,
): SessionClient {
	return createSessionClient({
		sessionId: options.sessionId,
		transport: getChatTransport(options.hostUrl),
		streamBaseUrl: `${options.hostUrl ?? ""}/chat-v3`,
		createSocket: (url) =>
			createDeferredSocket(options.host, options.hostUrl, url),
		mintId: randomUUID,
	});
}

export async function warmChatSession(
	options: ChatSessionTarget,
): Promise<void> {
	const client = createChatSessionClient(options);
	try {
		await prefetchChatSession(client);
	} finally {
		client.close();
	}
}
