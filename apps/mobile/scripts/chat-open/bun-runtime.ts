import type { OpenChatDb } from "@superset/chat-runtime";

/**
 * Bun's type package replaces the app's global `fetch` type, so these scripts
 * reach Bun through the shapes below and import nothing that loads it.
 */
export interface BunSocket<Data> {
	data: Data;
	send(data: string): number;
	close(): void;
}

export interface BunServer<Data> {
	upgrade(request: Request, options: { data: Data }): boolean;
}

interface ServeOptions<Data> {
	hostname: string;
	port: number;
	idleTimeout?: number;
	fetch(
		request: Request,
		server: BunServer<Data>,
	): Promise<Response | undefined>;
	websocket?: {
		open(socket: BunSocket<Data>): void;
		message(): void;
		close(socket: BunSocket<Data>): void;
	};
}

export interface Sql {
	(
		strings: TemplateStringsArray,
		...values: unknown[]
	): Promise<Record<string, unknown>[]>;
	(values: readonly string[]): unknown;
	close(): Promise<void>;
}

const bun = (await import("bun" as string)) as {
	serve<Data>(options: ServeOptions<Data>): unknown;
	SQL: new (url: string) => Sql;
};

export const serve = bun.serve;
export const openSql = (url: string): Sql => new bun.SQL(url);

const testing = (await import("@superset/chat-runtime/testing" as string)) as {
	createBunChatDb: OpenChatDb;
};
export const createBunChatDb = testing.createBunChatDb;
