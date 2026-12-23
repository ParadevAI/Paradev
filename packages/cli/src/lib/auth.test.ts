import { afterEach, describe, expect, mock, test } from "bun:test";
import { CLIError } from "@superset/cli-framework";
import { refreshAccessToken } from "./auth";

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

describe("refreshAccessToken", () => {
	test("refreshes as the client that issued the login", async () => {
		let sent: unknown;
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			sent = (init.body as URLSearchParams).get("client_id");
			return Response.json({ access_token: "at_refreshed" });
		}) as unknown as typeof fetch;

		await refreshAccessToken("rt_stored", "paradev-cli");

		expect(sent).toBe("paradev-cli");
	});

	test("sanitizes OAuth refresh failure details", async () => {
		globalThis.fetch = mock(
			async () =>
				new Response(
					JSON.stringify({
						error: "invalid_grant",
						access_token: "access-secret",
						refresh_token: "refresh-secret",
						redirect: "https://app.superset.test/callback?code=code-secret",
						cookie: "session=session-secret",
					}),
					{ status: 400 },
				),
		) as unknown as typeof fetch;

		let thrown: unknown;
		try {
			await refreshAccessToken("refresh-secret", "paradev-cli");
		} catch (error) {
			thrown = error;
		}

		expect(thrown).toBeInstanceOf(CLIError);
		const error = thrown as CLIError;
		const visibleText = `${error.message} ${error.suggestion ?? ""}`;
		expect(visibleText).toContain("Token refresh failed: 400");
		expect(visibleText).toContain("paradev auth login");
		expect(visibleText).not.toContain("access-secret");
		expect(visibleText).not.toContain("refresh-secret");
		expect(visibleText).not.toContain("session-secret");
		expect(visibleText).not.toContain("code-secret");
		expect(error).toMatchObject({ status: 400, oauthError: "invalid_grant" });
	});
});

describe("getPasteRedirectUri", () => {
	test("defaults to app.paradev.com when no web URL is set", () => {
		const { SUPERSET_WEB_URL: _, ...env } = process.env;
		const result = Bun.spawnSync({
			cmd: [
				process.execPath,
				"-e",
				'console.log((await import("./src/lib/auth.ts")).getPasteRedirectUri())',
			],
			cwd: `${import.meta.dir}/../..`,
			env: { ...env, NEXT_PUBLIC_ROOT_DOMAIN: "paradev.com" },
		});
		expect(result.stdout.toString().trim()).toBe(
			"https://app.paradev.com/cli/auth/code",
		);
	});
});
