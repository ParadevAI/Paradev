import type { DurableEnvelope } from "@superset/chat/protocol";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { ServerWebSocket } from "bun";
import {
	removeHostServiceSecret,
	setHostServiceSecret,
} from "renderer/lib/host-service-auth";

type SessionAnswer = {
	session: {
		id: string;
		status: string;
		harnessSessionId?: string | null;
		closedByUser?: boolean;
	} | null;
	cursor: null;
	live: boolean;
	lastError?: string;
};

export type HostCall = { path: string; input: Record<string, unknown> };

type Socket = ServerWebSocket<{ events: boolean }>;

const STREAM_PATH = /^\/chat-v3\/sessions\/[^/]+\/stream$/;
const t = initTRPC.create();

export function startChatHost() {
	const sessions = new Map<string, Omit<SessionAnswer, "cursor">>();
	const histories = new Map<string, DurableEnvelope[]>();
	const calls: HostCall[] = [];
	const eventSockets = new Set<Socket>();
	let created = 0;

	const recorded = (path: string, input: unknown) => {
		calls.push({ path, input: (input ?? {}) as Record<string, unknown> });
	};
	const anyInput = (input: unknown) => input;
	const sessionIdOf = (input: unknown) =>
		(input as { sessionId: string }).sessionId;

	const router = t.router({
		getSession: t.procedure.input(anyInput).query(({ input }) => {
			recorded("getSession", input);
			return {
				cursor: null,
				...(sessions.get(sessionIdOf(input)) ?? {
					session: null,
					live: false,
				}),
			};
		}),
		getItems: t.procedure.input(anyInput).query(({ input }) => {
			recorded("getItems", input);
			const { limit, before } = input as {
				limit?: number;
				before?: { seq: number };
			};
			const items = (histories.get(sessionIdOf(input)) ?? []).filter(
				(e) => !before || e.cursor.seq < before.seq,
			);
			const envelopes = limit ? items.slice(-limit) : items;
			return {
				ok: true,
				envelopes,
				nextBefore:
					items.length > envelopes.length ? envelopes[0]?.cursor : null,
			};
		}),
		createSession: t.procedure.input(anyInput).mutation(({ input }) => {
			recorded("createSession", input);
			created += 1;
			return { sessionId: `created-${created}` };
		}),
		closeSession: t.procedure.input(anyInput).mutation(({ input }) => {
			recorded("closeSession", input);
			const id = sessionIdOf(input);
			const previous = sessions.get(id);
			if (previous) sessions.set(id, { ...previous, live: false });
			return { closed: true };
		}),
		prompt: t.procedure.input(anyInput).mutation(({ input }) => {
			recorded("prompt", input);
			return { itemId: "item-1", queued: false };
		}),
	});

	const server = Bun.serve<{ events: boolean }>({
		port: 0,
		hostname: "127.0.0.1",
		fetch(request, bun) {
			const { pathname } = new URL(request.url);
			if (pathname === "/events" || STREAM_PATH.test(pathname)) {
				const upgraded = bun.upgrade(request, {
					data: { events: pathname === "/events" },
				});
				return upgraded ? undefined : new Response(null, { status: 400 });
			}
			return fetchRequestHandler({
				endpoint: "/chat-v3/trpc",
				req: request,
				router,
				allowMethodOverride: true,
			});
		},
		websocket: {
			open(socket) {
				if (socket.data.events) eventSockets.add(socket);
			},
			close(socket) {
				eventSockets.delete(socket);
			},
			message(socket, raw) {
				const message = JSON.parse(String(raw)) as { type: string };
				if (message.type === "ping") {
					socket.send(JSON.stringify({ type: "pong" }));
				}
			},
		},
	});
	const url = `http://127.0.0.1:${server.port}`;
	setHostServiceSecret(url, "host-secret");

	return {
		url,
		callsTo: (path: string) => calls.filter((call) => call.path === path),
		setSession(sessionId: string, answer: Omit<SessionAnswer, "cursor">) {
			sessions.set(sessionId, answer);
		},
		setHistory(sessionId: string, envelopes: DurableEnvelope[]) {
			histories.set(sessionId, envelopes);
		},
		sessionsChanged(workspaceId: string) {
			for (const socket of eventSockets) {
				socket.send(
					JSON.stringify({ type: "chat:sessions-changed", workspaceId }),
				);
			}
		},
		stop() {
			removeHostServiceSecret(url);
			void server.stop(true);
		},
	};
}

export type ChatHost = ReturnType<typeof startChatHost>;
