import type {
	McpServerEntry,
	McpTransportFactory,
} from "@earendil-works/pi-coding-agent";
import { StreamableHttpTransport } from "@earendil-works/pi-mcp";
import type { TurnApp } from "../../definition/index.ts";
import {
	apiBase,
	appServerConfig,
	CHAT_HEADER,
	TURN_TOKEN_HEADER,
} from "../appServer/index.ts";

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

/**
 * The Dev's apps as MCP servers for a turn's step in the API, and the transport pi connects them with.
 * Each request to the API names the chat and carries a turn token that is still valid.
 */
export function turnAppServers(input: {
	apps: TurnApp[];
	apiUrl: string;
	chatId: string;
	turnToken: () => Promise<TurnToken>;
	renewBeforeMs?: number;
	now?: () => number;
	fetch?: typeof fetch;
}): { servers: McpServerEntry[]; createTransport: McpTransportFactory } {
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
	const createTransport: McpTransportFactory = (entry, _cwd, authProvider) => {
		if (!("url" in entry.config) || !entry.config.url.startsWith(api)) {
			throw new Error(
				`MCP server "${entry.name}": only the API's app routes run in a turn's step`,
			);
		}
		return new StreamableHttpTransport({
			url: entry.config.url,
			headers: entry.config.headers,
			authProvider,
			fetch: async (url, init) => {
				const headers = new Headers(init?.headers);
				headers.set(TURN_TOKEN_HEADER, await token());
				return send(url, { ...init, headers });
			},
		});
	};
	return { servers, createTransport };
}
