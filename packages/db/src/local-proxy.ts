import { neonConfig } from "@neondatabase/serverless";

const LOCAL_DATABASE_HOST = "db.localtest.me";

export function isLocalProxy(databaseUrl: string): boolean {
	try {
		return new URL(databaseUrl).hostname === LOCAL_DATABASE_HOST;
	} catch {
		return false;
	}
}

export function configureLocalProxy(): void {
	neonConfig.fetchEndpoint = (host, port) => `http://${host}:${port}/sql`;
	neonConfig.wsProxy = (host, port) => `${host}:${port}/v2`;
	neonConfig.useSecureWebSocket = false;
}

export interface MigrationConnection {
	url: string | undefined;
	usesLocalProxy: boolean;
}

/**
 * Pick the URL `drizzle-kit migrate` connects with, and apply the local-proxy
 * settings when the stack is local.
 *
 * `drizzle-kit` builds its own driver rather than reusing `client.ts`, so
 * `configureLocalProxy()` has to run in the CLI process too: without it the
 * driver keeps `useSecureWebSocket` and dials `wss://<host>/v2` with no port,
 * which is the `ECONNREFUSED 127.0.0.1:443` the local setup hits every run.
 *
 * The gate reads `DATABASE_URL` and never `DATABASE_URL_UNPOOLED`. The unpooled
 * URL points at raw Postgres on `localhost`, whose hostname is not the proxy's,
 * so `isLocalProxy()` is false for it and a gate on that URL could never open —
 * and the serverless driver cannot speak the Postgres wire protocol at all, so
 * the proxy URL is the only one that works locally.
 *
 * Off the local stack the gate stays closed and the unpooled URL is returned
 * unchanged, which is what production and CI use today.
 */
export function resolveMigrationConnection(
	databaseUrl: string | undefined,
	unpooledUrl: string | undefined,
	applyLocalProxy: () => void = configureLocalProxy,
): MigrationConnection {
	if (databaseUrl && isLocalProxy(databaseUrl)) {
		applyLocalProxy();
		return { url: databaseUrl, usesLocalProxy: true };
	}
	return { url: unpooledUrl, usesLocalProxy: false };
}
