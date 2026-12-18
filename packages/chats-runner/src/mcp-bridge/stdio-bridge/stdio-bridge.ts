import {
	StdioClientTransport,
	type StdioServerParameters,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
	isInitializeRequest,
	isJSONRPCErrorResponse,
	isJSONRPCNotification,
	isJSONRPCRequest,
	isJSONRPCResultResponse,
	type JSONRPCMessage,
	LATEST_PROTOCOL_VERSION,
	type RequestId,
} from "@modelcontextprotocol/sdk/types.js";

const METHOD_NOT_FOUND = -32601;
const DEFAULT_START_TIMEOUT_MS = 30_000;
const SERVER_EXITED = -32000;

interface Pending {
	client: WebStandardStreamableHTTPServerTransport;
	id: RequestId;
}

interface Running {
	transport: StdioClientTransport;
	initResult: Record<string, unknown>;
	pending: Map<number, Pending>;
}

function errorResponse(id: RequestId, code: number, message: string) {
	return { jsonrpc: "2.0" as const, id, error: { code, message } };
}

/** A server stuck in its handshake may ignore the end of its stdin, which the SDK's close waits on. */
async function stopProcess(transport: StdioClientTransport) {
	const pid = transport.pid;
	if (pid !== null) {
		try {
			process.kill(pid, "SIGKILL");
		} catch {}
	}
	await transport.close();
}

function reply(
	client: WebStandardStreamableHTTPServerTransport,
	message: JSONRPCMessage,
) {
	client.send(message).catch(() => {});
}

/**
 * One stdio MCP server, started on the first request and kept while the box runs, served as stateless Streamable HTTP.
 * The bridge does the MCP handshake itself, so every HTTP client shares the one process: each client's `initialize`
 * gets the server's answer, and request ids are renumbered so two clients' ids never meet in the process.
 */
export class StdioBridge {
	private running: Promise<Running> | null = null;
	private live: Running | null = null;
	private nextId = 1;

	constructor(
		readonly name: string,
		private readonly params: StdioServerParameters,
		private readonly startTimeoutMs = DEFAULT_START_TIMEOUT_MS,
	) {}

	async handle(request: Request): Promise<Response> {
		if (request.method !== "POST")
			return new Response(null, { status: 405, headers: { allow: "POST" } });
		let running: Running;
		try {
			running = await this.ensure();
		} catch (err) {
			return Response.json(
				{
					error: `MCP server "${this.name}" did not start: ${(err as Error).message}`,
				},
				{ status: 502 },
			);
		}
		const client = new WebStandardStreamableHTTPServerTransport({
			enableJsonResponse: true,
		});
		client.onmessage = (message) => this.fromClient(running, client, message);
		await client.start();
		return client.handleRequest(request);
	}

	async close(): Promise<void> {
		const running = this.running;
		this.running = null;
		this.live = null;
		await (await running?.catch(() => null))?.transport.close();
	}

	private ensure(): Promise<Running> {
		this.running ??= this.start().catch((err: unknown) => {
			this.running = null;
			throw err;
		});
		return this.running;
	}

	private async start(): Promise<Running> {
		const transport = new StdioClientTransport({
			stderr: "inherit",
			...this.params,
		});
		const handshakeId = 0;
		const handshake = Promise.withResolvers<Record<string, unknown>>();
		const running: Running = {
			transport,
			initResult: {},
			pending: new Map(),
		};
		transport.onmessage = (message) => {
			if (
				(isJSONRPCResultResponse(message) || isJSONRPCErrorResponse(message)) &&
				message.id === handshakeId
			) {
				if (isJSONRPCResultResponse(message)) handshake.resolve(message.result);
				else handshake.reject(new Error(message.error.message));
				return;
			}
			this.fromServer(running, message);
		};
		const timeout = new Error(
			`it did not finish the MCP handshake within ${this.startTimeoutMs} ms`,
		);
		let timedOut = false;
		transport.onclose = () => {
			handshake.reject(timedOut ? timeout : new Error("the process exited"));
			this.exited(running);
		};
		transport.onerror = (err) =>
			console.error(`dev-runner: MCP server "${this.name}":`, err.message);
		await transport.start();
		await transport.send({
			jsonrpc: "2.0",
			id: handshakeId,
			method: "initialize",
			params: {
				protocolVersion: LATEST_PROTOCOL_VERSION,
				capabilities: {},
				clientInfo: { name: "dev-box-mcp-bridge", version: "1.0.0" },
			},
		});
		const timer = setTimeout(async () => {
			timedOut = true;
			await stopProcess(transport);
			handshake.reject(timeout);
		}, this.startTimeoutMs);
		try {
			running.initResult = await handshake.promise;
		} finally {
			clearTimeout(timer);
		}
		await transport.send({
			jsonrpc: "2.0",
			method: "notifications/initialized",
		});
		this.live = running;
		return running;
	}

	private exited(running: Running) {
		if (this.live === running) {
			this.live = null;
			this.running = null;
		}
		for (const { client, id } of running.pending.values())
			reply(
				client,
				errorResponse(id, SERVER_EXITED, `MCP server "${this.name}" exited`),
			);
		running.pending.clear();
	}

	private fromClient(
		running: Running,
		client: WebStandardStreamableHTTPServerTransport,
		message: JSONRPCMessage,
	) {
		if (isJSONRPCRequest(message) && isInitializeRequest(message)) {
			reply(client, {
				jsonrpc: "2.0",
				id: message.id,
				result: running.initResult,
			});
			return;
		}
		if (isJSONRPCRequest(message)) {
			const id = this.nextId++;
			running.pending.set(id, { client, id: message.id });
			running.transport.send({ ...message, id }).catch((err: unknown) => {
				running.pending.delete(id);
				reply(
					client,
					errorResponse(message.id, SERVER_EXITED, (err as Error).message),
				);
			});
			return;
		}
		if (
			isJSONRPCNotification(message) &&
			message.method === "notifications/cancelled"
		) {
			const requestId = message.params?.requestId;
			for (const [id, pending] of running.pending) {
				if (pending.client !== client || pending.id !== requestId) continue;
				void running.transport
					.send({ ...message, params: { ...message.params, requestId: id } })
					.catch(() => {});
			}
		}
	}

	private fromServer(running: Running, message: JSONRPCMessage) {
		if (isJSONRPCResultResponse(message) || isJSONRPCErrorResponse(message)) {
			if (typeof message.id !== "number") return;
			const pending = running.pending.get(message.id);
			if (!pending) return;
			running.pending.delete(message.id);
			reply(pending.client, { ...message, id: pending.id });
			return;
		}
		if (isJSONRPCRequest(message)) {
			const answer =
				message.method === "ping"
					? { jsonrpc: "2.0" as const, id: message.id, result: {} }
					: errorResponse(
							message.id,
							METHOD_NOT_FOUND,
							`${message.method} is not available through the box's MCP bridge`,
						);
			void running.transport.send(answer).catch(() => {});
		}
	}
}
