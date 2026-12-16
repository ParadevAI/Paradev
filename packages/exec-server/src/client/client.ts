import {
	type ErrorCode,
	type ExecMethod,
	type ExecParams,
	type ExecResult,
	errorResponse,
	methods,
	PROTOCOL_VERSION,
} from "../protocol";

export type ExecClientErrorCode = ErrorCode | "INVALID_RESPONSE" | "NETWORK";

export type ExecToken = string | (() => string | Promise<string>);

export type ExecFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface ExecClientOptions {
	baseUrl: string;
	token: ExecToken;
	fetch?: ExecFetch;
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

export function createExecClient(options: ExecClientOptions): ExecClient {
	const base = options.baseUrl.replace(/\/+$/, "");
	const send = options.fetch ?? ((url, init) => fetch(url, init));

	async function token(): Promise<string> {
		return typeof options.token === "string" ? options.token : options.token();
	}

	async function request(method: string, params: unknown): Promise<unknown> {
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		const bearer = await token();
		if (bearer !== "") headers.authorization = `Bearer ${bearer}`;

		let response: Response;
		try {
			response = await send(`${base}/${PROTOCOL_VERSION}/${method}`, {
				method: "POST",
				headers,
				body: JSON.stringify(params),
			});
		} catch (error) {
			throw new ExecClientError(
				method,
				0,
				"NETWORK",
				error instanceof Error ? error.message : String(error),
				{ cause: error },
			);
		}

		const text = await response.text();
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
				CODE_BY_STATUS[response.status] ??
					(response.status >= 500 ? "INTERNAL" : "INVALID_RESPONSE"),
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
