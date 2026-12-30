import { describe, expect, it } from "bun:test";
import { neonConfig } from "@neondatabase/serverless";

import {
	configureLocalProxy,
	isLocalProxy,
	resolveMigrationConnection,
} from "./local-proxy";

const PROXY_URL = "postgres://postgres:postgres@db.localtest.me:44432/main";
const RAW_LOCAL_URL = "postgres://postgres:postgres@localhost:5432/main";
const NEON_UNPOOLED_URL =
	"postgres://user:pass@ep-cool-name-123456.us-east-2.aws.neon.tech/main";

describe("isLocalProxy", () => {
	it("matches the proxy host", () => {
		expect(isLocalProxy(PROXY_URL)).toBe(true);
	});

	it("does not match raw local Postgres", () => {
		expect(isLocalProxy(RAW_LOCAL_URL)).toBe(false);
	});

	it("does not match a Neon host", () => {
		expect(isLocalProxy(NEON_UNPOOLED_URL)).toBe(false);
	});

	it("treats a non-URL as not local rather than throwing", () => {
		expect(isLocalProxy(undefined as unknown as string)).toBe(false);
		expect(isLocalProxy("")).toBe(false);
	});
});

describe("resolveMigrationConnection", () => {
	it("migrates through the proxy and applies its settings on a local stack", () => {
		let applied = 0;
		const connection = resolveMigrationConnection(PROXY_URL, RAW_LOCAL_URL, () => {
			applied += 1;
		});

		expect(connection.url).toBe(PROXY_URL);
		expect(connection.usesLocalProxy).toBe(true);
		expect(applied).toBe(1);
	});

	it("keeps the unpooled URL and applies nothing off the local stack", () => {
		let applied = 0;
		const connection = resolveMigrationConnection(
			NEON_UNPOOLED_URL,
			NEON_UNPOOLED_URL,
			() => {
				applied += 1;
			},
		);

		expect(connection.url).toBe(NEON_UNPOOLED_URL);
		expect(connection.usesLocalProxy).toBe(false);
		expect(applied).toBe(0);
	});

	// The unpooled URL is what the config used before, and it points at raw
	// Postgres: a gate on it could never open, so the gate has to read the
	// pooled URL. This is the case that made the old config dead.
	it("does not open the gate on the unpooled URL alone", () => {
		let applied = 0;
		const connection = resolveMigrationConnection(undefined, RAW_LOCAL_URL, () => {
			applied += 1;
		});

		expect(connection.url).toBe(RAW_LOCAL_URL);
		expect(connection.usesLocalProxy).toBe(false);
		expect(applied).toBe(0);
	});

	it("passes a missing unpooled URL through unchanged", () => {
		const connection = resolveMigrationConnection(undefined, undefined, () => {});

		expect(connection.url).toBeUndefined();
		expect(connection.usesLocalProxy).toBe(false);
	});

	it("never opens the gate when the pooled URL is absent", () => {
		let applied = 0;
		const connection = resolveMigrationConnection("", NEON_UNPOOLED_URL, () => {
			applied += 1;
		});

		expect(connection.url).toBe(NEON_UNPOOLED_URL);
		expect(connection.usesLocalProxy).toBe(false);
		expect(applied).toBe(0);
	});
});

describe("configureLocalProxy", () => {
	it("points the driver at the proxy and drops TLS", () => {
		const before = {
			fetchEndpoint: neonConfig.fetchEndpoint,
			wsProxy: neonConfig.wsProxy,
			useSecureWebSocket: neonConfig.useSecureWebSocket,
		};
		try {
			// The CLI process starts from the driver defaults, which are secure.
			neonConfig.useSecureWebSocket = true;

			configureLocalProxy();

			expect(neonConfig.useSecureWebSocket).toBe(false);
			expect(neonConfig.fetchEndpoint?.("db.localtest.me", 44432)).toBe(
				"http://db.localtest.me:44432/sql",
			);
			expect(neonConfig.wsProxy?.("db.localtest.me", 44432)).toBe(
				"db.localtest.me:44432/v2",
			);
		} finally {
			Object.assign(neonConfig, before);
		}
	});
});
