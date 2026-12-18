import {
	type ErrorCode,
	type ExecMethod,
	type ExecParams,
	type ExecResult,
	errorResponse,
	MAX_RESPONSE_BYTES,
	methods,
	PROTOCOL_VERSION,
} from "../protocol";

const DEFAULT_TIMEOUT_MS = 60_000;

export type ExecClientErrorCode = ErrorCode | "INVALID_RESPONSE" | "NETWORK";

export type ExecToken = string | (() => string | Promise<string>);

export type ExecFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface ExecClientOptions {
	baseUrl: string;
	token: ExecToken;
	fetch?: ExecFetch;
	/** Added to a call's own `waitMs`. */
	timeoutMs?: number;
	maxResponseBytes?: number;
}

export class ExecClientError extends Error {
	constructor(
		readonly method: string,
		readonly status: number,
		readonly code: ExecClientErrorCode,
		message: string,
		options?: { cause?: unknown },
	) {
		super(`${method}: ${message}`, options);
		this.name = "ExecClientError";
	}

	get isAuthError(): boolean {
		return this.code === "UNAUTHORIZED";
	}
}

export interface ExecClient {
	initialize(
		params: ExecParams<"initialize">,
	): Promise<ExecResult<"initialize">>;
	processStart(
		params: ExecParams<"process/start">,
	): Promise<ExecResult<"process/start">>;
	processRead(
		params: ExecParams<"process/read">,
	): Promise<ExecResult<"process/read">>;
	processTerminate(
		params: ExecParams<"process/terminate">,
	): Promise<ExecResult<"process/terminate">>;
	processList(
		params: ExecParams<"process/list">,
	): Promise<ExecResult<"process/list">>;
	fsReadFile(
		params: ExecParams<"fs/readFile">,
	): Promise<ExecResult<"fs/readFile">>;
	fsWriteFile(
		params: ExecParams<"fs/writeFile">,
	): Promise<ExecResult<"fs/writeFile">>;
	fsGetMetadata(
		params: ExecParams<"fs/getMetadata">,
	): Promise<ExecResult<"fs/getMetadata">>;
	fsReadDirectory(
		params: ExecParams<"fs/readDirectory">,
	): Promise<ExecResult<"fs/readDirectory">>;
	fsCreateDirectory(
		params: ExecParams<"fs/createDirectory">,
	): Promise<ExecResult<"fs/createDirectory">>;
	call<M extends ExecMethod>(
		method: M,
		params: ExecParams<M>,
	): Promise<ExecResult<M>>;
	callUnchecked(method: string, params: unknown): Promise<unknown>;
}

const CODE_BY_STATUS: Record<number, ErrorCode> = {
	400: "BAD_REQUEST",
	401: "UNAUTHORIZED",
	403: "FORBIDDEN",
	404: "NOT_FOUND",
	412: "PRECONDITION_FAILED",
	413: "PAYLOAD_TOO_LARGE",
};

const LOOPBACK_HOSTS = new Set(["localhost", "[::1]"]);

function isLoopback(hostname: string): boolean {
	return LOOPBACK_HOSTS.has(hostname) || /^127\.\d+\.\d+\.\d+$/.test(hostname);
}

export function createExecClient(options: ExecClientOptions): ExecClient {
	const base = options.baseUrl.replace(/\/+$/, "");
	const target = new URL(base);
	if (
		!options.fetch &&
		target.protocol === "http:" &&
		!isLoopback(target.hostname)
	) {
		throw new Error(
			`Refusing to send an exec token over plain HTTP to ${target.host}: use https.`,
		);
	}
	const send = options.fetch ?? ((url, init) => fetch(url, init));
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const maxResponseBytes = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;

	async function token(): Promise<string> {
		return typeof options.token === "string" ? options.token : options.token();
	}

	async function request(method: string, params: unknown): Promise<unknown> {
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		const bearer = await token();
		if (bearer !== "") headers.authorization = `Bearer ${bearer}`;

		const waitMs = (params as { waitMs?: unknown } | null)?.waitMs;
		const signal = AbortSignal.timeout(
			timeoutMs + (typeof waitMs === "number" ? waitMs : 0),
		);
		let response: Response;
		try {
			response = await send(`${base}/${PROTOCOL_VERSION}/${method}`, {
				method: "POST",
				headers,
				body: JSON.stringify(params),
				signal,
			});
		} catch (error) {
			throw new ExecClientError(method, 0, "NETWORK", messageOf(error), {
				cause: error,
			});
		}
		let text: string;
		try {
			text = await readLimited(method, response, maxResponseBytes);
		} catch (error) {
			if (error instanceof ExecClientError) throw error;
			throw new ExecClientError(
				method,
				response.status,
				response.ok ? "NETWORK" : codeForStatus(response.status),
				`HTTP ${response.status}: the body could not be read: ${messageOf(error)}`,
				{ cause: error },
			);
		}

		let body: unknown;
		try {
			body = text === "" ? undefined : JSON.parse(text);
		} catch {
			body = undefined;
		}

		if (!response.ok) {
			const parsed = errorResponse.safeParse(body);
			if (parsed.success) {
				throw new ExecClientError(
					method,
					response.status,
					parsed.data.error.code,
					parsed.data.error.message,
				);
			}
			throw new ExecClientError(
				method,
				response.status,
				codeForStatus(response.status),
				`HTTP ${response.status}: ${text.slice(0, 500)}`,
			);
		}
		if (body === undefined) {
			throw new ExecClientError(
				method,
				response.status,
				"INVALID_RESPONSE",
				"The response is not JSON.",
			);
		}
		return body;
	}

	async function call<M extends ExecMethod>(
		method: M,
		params: ExecParams<M>,
	): Promise<ExecResult<M>> {
		const body = await request(method, params);
		const parsed = methods[method].result.safeParse(body);
		if (!parsed.success) {
			throw new ExecClientError(
				method,
				200,
				"INVALID_RESPONSE",
				`The result does not match ${PROTOCOL_VERSION}: ${parsed.error.message}`,
			);
		}
		return parsed.data as ExecResult<M>;
	}

	return {
		initialize: (params) => call("initialize", params),
		processStart: (params) => call("process/start", params),
		processRead: (params) => call("process/read", params),
		processTerminate: (params) => call("process/terminate", params),
		processList: (params) => call("process/list", params),
		fsReadFile: (params) => call("fs/readFile", params),
		fsWriteFile: (params) => call("fs/writeFile", params),
		fsGetMetadata: (params) => call("fs/getMetadata", params),
		fsReadDirectory: (params) => call("fs/readDirectory", params),
		fsCreateDirectory: (params) => call("fs/createDirectory", params),
		call,
		callUnchecked: request,
	};
}

function codeForStatus(status: number): ExecClientErrorCode {
	return (
		CODE_BY_STATUS[status] ?? (status >= 500 ? "INTERNAL" : "INVALID_RESPONSE")
	);
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function readLimited(
	method: string,
	response: Response,
	maxBytes: number,
): Promise<string> {
	if (!response.body) return "";
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > maxBytes) {
			await reader.cancel().catch(() => {});
			throw new ExecClientError(
				method,
				response.status,
				"INVALID_RESPONSE",
				`The response is larger than ${maxBytes} bytes.`,
			);
		}
		chunks.push(value);
	}
	return Buffer.concat(chunks).toString("utf8");
}
