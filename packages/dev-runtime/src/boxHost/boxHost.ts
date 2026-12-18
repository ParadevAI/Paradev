import {
	createExecClient,
	type ExecClient,
	ExecClientError,
	type ExecFetch,
} from "@superset/exec-server/client";
import type {
	ExecMethod,
	ExecParams,
	ExecResult,
} from "@superset/exec-server/protocol";

export interface BoxLease {
	boxId: string;
	url: string;
	token: string;
	expiresAt: number;
}

export type EnsureBox = (boxKey: string) => Promise<BoxLease>;

export interface BoxHostOptions {
	boxKey: string;
	ensureBox: EnsureBox;
	env?: Record<string, string>;
	now?: () => number;
	fetch?: ExecFetch;
	renewMarginMs?: number;
	/** Runs on each new box connection, before the call that made it; a failure fails that call. */
	prepare?: (client: ExecClient, lease: BoxLease) => Promise<void>;
}

export type BoxHost = ExecClient;

export const DEFAULT_RENEW_MARGIN_MS = 60_000;

interface Connection {
	lease: BoxLease;
	client: ExecClient;
}

export function createBoxHost(options: BoxHostOptions): BoxHost {
	const now = options.now ?? Date.now;
	const margin = options.renewMarginMs ?? DEFAULT_RENEW_MARGIN_MS;
	let current: Promise<Connection> | undefined;

	function connect(): Promise<Connection> {
		const pending = options.ensureBox(options.boxKey).then(async (lease) => {
			const client = createExecClient({
				baseUrl: lease.url,
				token: lease.token,
				fetch: options.fetch,
			});
			await options.prepare?.(client, lease);
			return { lease, client };
		});
		current = pending;
		pending.catch(() => {
			if (current === pending) current = undefined;
		});
		return pending;
	}

	function replace(stale: Promise<Connection>): Promise<Connection> {
		return current === stale || current === undefined ? connect() : current;
	}

	async function fresh(): Promise<{
		connection: Connection;
		used: Promise<Connection>;
	}> {
		const used = current ?? connect();
		const connection = await used;
		if (connection.lease.expiresAt - now() > margin) {
			return { connection, used };
		}
		const renewed = replace(used);
		return { connection: await renewed, used: renewed };
	}

	async function run<T>(send: (client: ExecClient) => Promise<T>): Promise<T> {
		const { connection, used } = await fresh();
		try {
			return await send(connection.client);
		} catch (error) {
			if (!(error instanceof ExecClientError && error.isAuthError)) throw error;
			const renewed = await replace(used);
			return send(renewed.client);
		}
	}

	function withEnv<M extends ExecMethod>(
		method: M,
		params: ExecParams<M>,
	): ExecParams<M> {
		if (method !== "process/start" || !options.env) return params;
		const start = params as ExecParams<"process/start">;
		return {
			...start,
			env: { ...options.env, ...start.env },
		} as ExecParams<M>;
	}

	function call<M extends ExecMethod>(
		method: M,
		params: ExecParams<M>,
	): Promise<ExecResult<M>> {
		const sent = withEnv(method, params);
		return run((client) => client.call(method, sent));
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
		callUnchecked: (method, params) =>
			run((client) => client.callUnchecked(method, params)),
	};
}
