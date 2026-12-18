import type { McpServerEntry } from "@earendil-works/pi-coding-agent";
import type { TurnApp } from "../../definition/index.ts";
import {
	apiBase,
	appServerConfig,
	CHAT_HEADER,
	TOOL_CALL_HEADER,
	TURN_TOKEN_HEADER,
} from "../appServer/index.ts";
import { type ToolCallIds, toolCallIds } from "../toolCallIds/index.ts";

/** A turn token and when it ends, in epoch milliseconds. */
export interface TurnToken {
	token: string;
	expiresAt: number;
}

const RENEW_BEFORE_MS = 60_000;

/** The current turn token, asked again once it is within `renewBeforeMs` of its end. */
export function turnTokenSource(
	provider: () => Promise<TurnToken>,
	opts: { renewBeforeMs?: number; now?: () => number } = {},
): () => Promise<string> {
	const renewBeforeMs = opts.renewBeforeMs ?? RENEW_BEFORE_MS;
	const now = opts.now ?? Date.now;
	let held: TurnToken | null = null;
	let asking: Promise<TurnToken> | null = null;
	return async () => {
		if (held && held.expiresAt - renewBeforeMs > now()) return held.token;
		asking ??= provider().finally(() => {
			asking = null;
		});
		held = await asking;
		return held.token;
	};
}

/** pi-mcp's StreamableHttpTransport, from the copy of pi that runs the session. */
export type AppTransport<Auth, Transport> = new (options: {
	url: string;
	headers?: Record<string, string>;
	authProvider?: Auth | undefined;
	fetch: (url: string | URL, init?: RequestInit) => Promise<Response>;
}) => Transport;

export interface TurnAppServers<Auth, Transport> {
	servers: McpServerEntry[];
	createTransport: (
		entry: McpServerEntry,
		cwd: string,
		authProvider: Auth | undefined,
	) => Transport;
	extension: ToolCallIds["extension"];
}

/** The tool and arguments of a `tools/call` request body. */
/** A request's headers as a new Headers; its type differs between runtimes, so its shape is read, not assumed. */
function headersOf(init: unknown): Headers {
	const headers = new Headers();
	if (init instanceof Headers) {
		init.forEach((value, name) => {
			headers.append(name, value);
		});
	} else if (Array.isArray(init)) {
		for (const pair of init) {
			if (
				Array.isArray(pair) &&
				typeof pair[0] === "string" &&
				typeof pair[1] === "string"
			)
				headers.append(pair[0], pair[1]);
		}
	} else if (init && typeof init === "object") {
		for (const [name, value] of Object.entries(init)) {
			if (typeof value === "string") headers.append(name, value);
		}
	}
	return headers;
}

function calledTool(
	body: RequestInit["body"],
): { name: string; arguments: unknown } | null {
	if (typeof body !== "string") return null;
	try {
		const message = JSON.parse(body) as {
			method?: unknown;
			params?: { name?: unknown; arguments?: unknown };
		};
		return message.method === "tools/call" &&
			typeof message.params?.name === "string"
			? { name: message.params.name, arguments: message.params.arguments }
			: null;
	} catch {
		return null;
	}
}

/**
 * The Dev's apps as MCP servers for a turn's step in the API, and the transport pi connects them with.
 * Each request to the API names the chat and carries a turn token that is still valid, and a
 * tool call names its call id. `extension` is the pi extension that keeps those ids.
 */
export function turnAppServers<Auth, Transport>(input: {
	apps: TurnApp[];
	transport: AppTransport<Auth, Transport>;
	apiUrl: string;
	chatId: string;
	turnToken: () => Promise<TurnToken>;
	renewBeforeMs?: number;
	now?: () => number;
	fetch?: typeof fetch;
	calls?: ToolCallIds;
}): TurnAppServers<Auth, Transport> {
	const calls = input.calls ?? toolCallIds();
	const api = apiBase(input.apiUrl);
	const token = turnTokenSource(input.turnToken, input);
	const send = input.fetch ?? fetch;
	const servers = input.apps.map(
		(app): McpServerEntry => ({
			name: app.name,
			config: {
				...appServerConfig(input.apiUrl, app),
				headers: { [CHAT_HEADER]: input.chatId },
			},
			source: "dev-runtime/apps",
			scope: "extension",
		}),
	);
	const createTransport: TurnAppServers<Auth, Transport>["createTransport"] = (
		entry,
		_cwd,
		authProvider,
	) => {
		if (!("url" in entry.config) || !entry.config.url.startsWith(api)) {
			throw new Error(
				`MCP server "${entry.name}": only the API's app routes run in a turn's step`,
			);
		}
		return new input.transport({
			url: entry.config.url,
			headers: entry.config.headers,
			authProvider,
			fetch: async (url, init) => {
				const headers = headersOf(init?.headers);
				headers.set(TURN_TOKEN_HEADER, await token());
				const call = calledTool(init?.body);
				const id = call && calls.take(entry.name, call.name, call.arguments);
				if (id) headers.set(TOOL_CALL_HEADER, id);
				return send(url, { ...init, headers });
			},
		});
	};
	return { servers, createTransport, extension: calls.extension };
}
