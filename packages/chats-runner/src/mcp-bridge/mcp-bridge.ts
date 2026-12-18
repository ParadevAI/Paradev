import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, join } from "node:path";
import { MAX_REQUEST_BYTES } from "@superset/exec-server/protocol";
import type { ExecGrant } from "../auth/auth.ts";
import { fileServers, resolveEnv } from "../plugins/plugins.ts";
import {
	bearerToken,
	guardedWebRequest,
	sendWebResponse,
} from "../web-request/web-request.ts";
import { StdioBridge } from "./stdio-bridge/stdio-bridge.ts";
import {
	proxyMcpRequest,
	type UrlServerConfig,
} from "./url-proxy/url-proxy.ts";

export const MCP_PATH_PREFIX = "/mcp/";

export interface StdioServerConfig {
	command: string;
	args?: string[];
	env?: Record<string, string>;
	cwd?: string;
}

export interface McpBridgeServer {
	name: string;
	config: StdioServerConfig | UrlServerConfig;
}

export interface McpBridgeOptions {
	/** Read on every request, so a change to the list applies without a restart. */
	servers: () => McpBridgeServer[];
	verify: (token: string) => Promise<ExecGrant>;
	/** Where a command runs when its entry names no folder, and what a relative `cwd` is relative to. */
	cwd: string;
	/** How long a command server may take to answer `initialize` before it is stopped. */
	startTimeoutMs?: number;
	maxBodyBytes?: number;
}

export interface McpBridge {
	handle: (request: Request) => Promise<Response>;
	/** `handle` on the runner's port: refuses a caller with no valid token before it reads the body, and a body over the limit. */
	serve: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
	close: () => Promise<void>;
}

/** The command and url servers in the Dev's `mcp.json`. */
export function mcpJsonServers(agentDir: string): () => McpBridgeServer[] {
	return () =>
		fileServers(join(agentDir, "mcp.json")).servers.flatMap(
			({ name, config }): McpBridgeServer[] => {
				if ("command" in config && typeof config.command === "string")
					return [{ name, config: config as StdioServerConfig }];
				if ("url" in config && typeof config.url === "string")
					return [{ name, config: config as UrlServerConfig }];
				return [];
			},
		);
}

function stringEnv(): Record<string, string> {
	return Object.fromEntries(
		Object.entries(process.env).filter(
			(entry): entry is [string, string] => entry[1] !== undefined,
		),
	);
}

/**
 * `/mcp/<name>`: each server the box knows, as a Streamable HTTP MCP endpoint for `exec` token holders. A command
 * server runs in the box; a url server is called from the box, so the request never leaves from the API.
 */
export function createMcpBridge(opts: McpBridgeOptions): McpBridge {
	const bridges = new Map<string, { key: string; bridge: StdioBridge }>();

	async function stdioBridge(name: string, config: StdioServerConfig) {
		const key = JSON.stringify(config);
		const known = bridges.get(name);
		if (known?.key === key) return known.bridge;
		await known?.bridge.close();
		const env = Object.fromEntries(
			Object.entries(config.env ?? {}).map(([k, v]) => [
				k,
				resolveEnv(v, name),
			]),
		);
		const cwd = config.cwd
			? isAbsolute(config.cwd)
				? config.cwd
				: join(opts.cwd, config.cwd)
			: opts.cwd;
		const bridge = new StdioBridge(
			name,
			{
				command: config.command,
				args: config.args,
				env: { ...stringEnv(), ...env },
				cwd,
			},
			opts.startTimeoutMs,
		);
		bridges.set(name, { key, bridge });
		return bridge;
	}

	const allowed = (token: string) =>
		opts.verify(token).then(
			() => true,
			() => false,
		);

	async function authorized(request: Request) {
		const token = bearerToken(request);
		return token !== null && allowed(token);
	}

	const handle = async (request: Request): Promise<Response> => {
		if (!(await authorized(request)))
			return Response.json({ error: "Unauthorized" }, { status: 401 });
		const { pathname } = new URL(request.url);
		const name = decodeURIComponent(pathname.slice(MCP_PATH_PREFIX.length));
		const server = opts.servers().find((s) => s.name === name);
		if (!server)
			return Response.json(
				{ error: `No MCP server named "${name}"` },
				{ status: 404 },
			);
		try {
			if ("command" in server.config)
				return (await stdioBridge(name, server.config)).handle(request);
			return await proxyMcpRequest(request, server.config, (value) =>
				resolveEnv(value, name),
			);
		} catch (err) {
			return Response.json(
				{ error: `MCP server "${name}": ${(err as Error).message}` },
				{ status: 502 },
			);
		}
	};

	return {
		handle,
		serve: async (req, res) => {
			const request = await guardedWebRequest(req, res, {
				allowed,
				maxBytes: opts.maxBodyBytes ?? MAX_REQUEST_BYTES,
			});
			if (request) await sendWebResponse(res, await handle(request));
		},
		close: async () => {
			await Promise.all(
				[...bridges.values()].map(({ bridge }) => bridge.close()),
			);
			bridges.clear();
		},
	};
}
