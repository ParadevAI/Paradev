import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigFileSessionTokenSource } from "./ConfigFileSessionTokenSource.ts";

let dir: string;
const realFetch = globalThis.fetch;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "superset-auth-config-"));
	globalThis.fetch = (async () =>
		new Response(
			JSON.stringify({
				access_token: "at_refreshed",
				refresh_token: "rt_refreshed",
				expires_in: 3600,
			}),
			{ headers: { "Content-Type": "application/json" } },
		)) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	rmSync(dir, { recursive: true, force: true });
});

function writeAuthConfig(path: string): void {
	writeFileSync(
		path,
		JSON.stringify({
			auth: {
				accessToken: "at_stale",
				refreshToken: "rt_stale",
				expiresAt: 0,
			},
		}),
		{ mode: 0o600 },
	);
}

describe("ConfigFileSessionTokenSource", () => {
	test("persists a refreshed token", async () => {
		const configPath = join(dir, "config.json");
		writeAuthConfig(configPath);
		const source = new ConfigFileSessionTokenSource({
			configPath,
			apiUrl: "https://api.test",
		});
		source.invalidateCache();

		expect(await source.getSessionToken()).toBe("at_refreshed");

		expect(JSON.parse(readFileSync(configPath, "utf-8")).auth.accessToken).toBe(
			"at_refreshed",
		);
	});

	test.each([
		["the client that issued the login", "paradev-cli", "paradev-cli"],
		["superset-cli for a login saved without one", undefined, "superset-cli"],
	])("refreshes as %s", async (_name, clientId, sentClientId) => {
		const configPath = join(dir, "config.json");
		writeFileSync(
			configPath,
			JSON.stringify({
				auth: {
					accessToken: "at_stale",
					refreshToken: "rt_stale",
					expiresAt: 0,
					clientId,
				},
			}),
			{ mode: 0o600 },
		);
		const respond = globalThis.fetch;
		let sent: unknown;
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			sent = (init.body as URLSearchParams).get("client_id");
			return respond(url, init);
		}) as unknown as typeof fetch;
		const source = new ConfigFileSessionTokenSource({
			configPath,
			apiUrl: "https://api.test",
		});
		source.invalidateCache();

		await source.getSessionToken();

		expect(sent).toBe(sentClientId);
		expect(JSON.parse(readFileSync(configPath, "utf-8")).auth.clientId).toBe(
			clientId,
		);
	});

	test("writes through a symlinked config instead of replacing it", async () => {
		const dotfiles = join(dir, "dotfiles");
		const home = join(dir, "home");
		mkdirSync(dotfiles);
		mkdirSync(home);
		const real = join(dotfiles, "superset-auth.json");
		writeAuthConfig(real);
		const configPath = join(home, "config.json");
		symlinkSync(real, configPath);

		const source = new ConfigFileSessionTokenSource({
			configPath,
			apiUrl: "https://api.test",
		});
		source.invalidateCache();

		expect(await source.getSessionToken()).toBe("at_refreshed");

		expect(lstatSync(configPath).isSymbolicLink()).toBe(true);
		expect(JSON.parse(readFileSync(real, "utf-8")).auth).toEqual({
			accessToken: "at_refreshed",
			refreshToken: "rt_refreshed",
			expiresAt: expect.any(Number),
		});
	});
	test("refreshes once when two processes refresh the same config", async () => {
		const configPath = join(dir, "config.json");
		writeAuthConfig(configPath);
		let refreshCalls = 0;
		globalThis.fetch = (async () => {
			refreshCalls++;
			await new Promise((resolve) => setTimeout(resolve, 50));
			return new Response(
				JSON.stringify({
					access_token: "at_refreshed",
					refresh_token: "rt_refreshed",
					expires_in: 3600,
				}),
			);
		}) as unknown as typeof fetch;
		const sources = [0, 1].map(
			() =>
				new ConfigFileSessionTokenSource({
					configPath,
					apiUrl: "https://api.test",
				}),
		);
		for (const source of sources) source.invalidateCache();

		const tokens = await Promise.all(
			sources.map((source) => source.getSessionToken()),
		);

		expect(tokens).toEqual(["at_refreshed", "at_refreshed"]);
		expect(refreshCalls).toBe(1);
	});

	test("stops sending a refresh token the server rejected", async () => {
		const configPath = join(dir, "config.json");
		writeAuthConfig(configPath);
		let refreshCalls = 0;
		globalThis.fetch = (async () => {
			refreshCalls++;
			return new Response(JSON.stringify({ error: "invalid_grant" }), {
				status: 400,
			});
		}) as unknown as typeof fetch;
		const source = new ConfigFileSessionTokenSource({
			configPath,
			apiUrl: "https://api.test",
			timings: { rejectedSettleMs: 0 },
		});

		for (let i = 0; i < 3; i++) {
			source.invalidateCache();
			await expect(source.getSessionToken()).rejects.toThrow("Session expired");
		}
		expect(refreshCalls).toBe(1);

		writeFileSync(
			configPath,
			JSON.stringify({
				auth: {
					accessToken: "at_new_login",
					refreshToken: "rt_new_login",
					expiresAt: 0,
				},
			}),
			{ mode: 0o600 },
		);
		globalThis.fetch = (async () => {
			refreshCalls++;
			return new Response(
				JSON.stringify({ access_token: "at_refreshed", expires_in: 3600 }),
			);
		}) as unknown as typeof fetch;

		expect(await source.getSessionToken()).toBe("at_refreshed");
		expect(refreshCalls).toBe(2);
	});

	test("keeps retrying a refresh that failed on the server's side", async () => {
		const configPath = join(dir, "config.json");
		writeAuthConfig(configPath);
		let refreshCalls = 0;
		globalThis.fetch = (async () => {
			refreshCalls++;
			return new Response("", { status: 503 });
		}) as unknown as typeof fetch;
		const source = new ConfigFileSessionTokenSource({
			configPath,
			apiUrl: "https://api.test",
			refreshRetryDelayMs: 0,
		});

		for (let i = 0; i < 2; i++) {
			source.invalidateCache();
			await expect(source.getSessionToken()).rejects.toThrow("Session expired");
		}
		expect(refreshCalls).toBe(2);
	});

	test("waits before sending again after a failed refresh, but uses a token another process stored", async () => {
		const configPath = join(dir, "config.json");
		writeAuthConfig(configPath);
		let refreshCalls = 0;
		globalThis.fetch = (async () => {
			refreshCalls++;
			return new Response("", { status: 429 });
		}) as unknown as typeof fetch;
		const source = new ConfigFileSessionTokenSource({
			configPath,
			apiUrl: "https://api.test",
		});

		for (let i = 0; i < 5; i++) {
			source.invalidateCache();
			await expect(source.getSessionToken()).rejects.toThrow("Session expired");
		}
		expect(refreshCalls).toBe(1);

		writeFileSync(
			configPath,
			JSON.stringify({
				auth: {
					accessToken: "at_from_cli",
					refreshToken: "rt_from_cli",
					expiresAt: Date.now() + 60 * 60 * 1000,
				},
			}),
		);
		expect(await source.getSessionToken()).toBe("at_from_cli");
		expect(refreshCalls).toBe(1);
	});
});
