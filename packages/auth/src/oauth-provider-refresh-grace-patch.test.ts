import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { oauthProvider } from "@better-auth/oauth-provider";
import { REFRESH_TIMINGS } from "@superset/shared/oauth-refresh";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { bearer, jwt } from "better-auth/plugins";
import { z } from "zod";
import {
	guardCredentials,
	type latestBanEvent,
	userInfoGuard,
} from "./account-access";
import { consentResources, oauthClientOptions } from "./lib/oauth-resources";

// Guards the bun patch on @better-auth/oauth-provider (patches/README.md).
// patchedDependencies is keyed to an exact version, so a bump silently drops
// the patch, and parallel CLI refreshes log the user out on every machine
// again (GH #8426). If this fails after a bump, re-create the patch per
// patches/README.md; do NOT delete the test.
const repoRoot = join(import.meta.dir, "../../..");
const API_URL = "http://localhost:3999";
const ADMIN_URL = "https://admin.example.com/api/mcp";
const CLIENT_ID = "superset-cli";
const GRACE_MS = 10 * 60 * 1000;

type Row = Record<string, unknown>;

async function setup(clientId = CLIENT_ID, lookup?: typeof latestBanEvent) {
	const db: Record<string, Row[]> = {};
	const warnings: string[] = [];
	const auth = betterAuth({
		baseURL: API_URL,
		secret: "oauth-provider-patch-test-secret-0123456789",
		database: lookup
			? guardCredentials(memoryAdapter(db), lookup)
			: memoryAdapter(db),
		logger: {
			level: "warn",
			log: (_level: string, message: string) => warnings.push(message),
		},
		plugins: [
			bearer(),
			jwt(),
			oauthProvider({
				customUserInfoClaims: lookup ? userInfoGuard(lookup) : undefined,
				loginPage: `${API_URL}/sign-in`,
				consentPage: `${API_URL}/consent`,
				...oauthClientOptions(API_URL, ADMIN_URL),
				silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
			}),
		],
	});
	const ctx = await auth.$context;
	for (const model of Object.keys(ctx.tables)) db[model] ??= [];
	const user = await ctx.internalAdapter.createUser(
		{
			email: "patch@test.local",
			name: "Patch",
			emailVerified: true,
		},
		{ method: "email-password" },
	);
	await ctx.adapter.create({
		model: "oauthClient",
		data: {
			clientId,
			scopes: ["openid", "offline_access"],
			grantTypes: ["authorization_code", "refresh_token"],
			tokenEndpointAuthMethod: "none",
			redirectUris: ["http://127.0.0.1/callback"],
			createdAt: new Date(),
			updatedAt: new Date(),
		},
	});
	const seedRefreshToken = async (token: string) =>
		ctx.adapter.create({
			model: "oauthRefreshToken",
			data: {
				token: createHash("sha256").update(token).digest("base64url"),
				clientId,
				userId: user.id,
				scopes: ["openid", "offline_access"],
				createdAt: new Date(),
				expiresAt: new Date(Date.now() + 86_400_000),
			},
		});
	const requestToken = (params: Record<string, string>) =>
		auth.handler(
			new Request(`${API_URL}/api/auth/oauth2/token`, {
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({ client_id: clientId, ...params }),
			}),
		);
	const refresh = (token: string, resource = API_URL) =>
		requestToken({
			grant_type: "refresh_token",
			refresh_token: token,
			resource,
		});
	const authorize = async (resource?: string) => {
		const session = await ctx.internalAdapter.createSession(user.id);
		const redirectUri = "http://127.0.0.1/callback";
		const verifier = "v".repeat(43);
		const url = new URL("/api/auth/oauth2/authorize", API_URL);
		url.search = new URLSearchParams({
			client_id: clientId,
			redirect_uri: redirectUri,
			response_type: "code",
			scope: "openid offline_access",
			code_challenge: createHash("sha256").update(verifier).digest("base64url"),
			code_challenge_method: "S256",
			state: "test-state",
		}).toString();
		if (resource) url.searchParams.set("resource", resource);
		const response = await auth.handler(
			new Request(url.href, {
				headers: {
					authorization: `Bearer ${session.token}`,
					accept: "text/html",
				},
			}),
		);
		const location = new URL(response.headers.get("location") ?? "");
		expect(location.pathname).toBe("/consent");
		const params = Object.fromEntries(
			[...location.searchParams.keys()].map((key) => {
				const values = location.searchParams.getAll(key);
				return [key, values.length === 1 ? values[0] : values];
			}),
		);
		expect(await consentResources(params, ctx.secret)).toEqual(
			resource ? [resource] : [],
		);
		expect(
			await consentResources(
				{ ...params, resource: [resource ?? API_URL, ADMIN_URL] },
				ctx.secret,
			),
		).toEqual([]);
		const consent = await auth.handler(
			new Request(`${API_URL}/api/auth/oauth2/consent`, {
				method: "POST",
				headers: {
					authorization: `Bearer ${session.token}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({
					accept: true,
					oauth_query: location.search.slice(1),
				}),
			}),
		);
		expect(consent.status).toBe(200);
		const result = z.object({ url: z.string() }).parse(await consent.json());
		const code = new URL(result.url).searchParams.get("code");
		if (!code) throw new Error("Missing authorization code");
		return (target?: string) =>
			requestToken({
				grant_type: "authorization_code",
				code,
				code_verifier: verifier,
				redirect_uri: redirectUri,
				...(target ? { resource: target } : {}),
			});
	};
	const liveTokens = () =>
		(db.oauthRefreshToken ?? []).filter((row) => !row.revoked).length;
	const backdateRevocations = (ms: number) => {
		for (const row of db.oauthRefreshToken ?? []) {
			if (row.revoked) row.revoked = new Date(Date.now() - ms);
		}
	};
	return {
		auth,
		authorize,
		seedRefreshToken,
		refresh,
		liveTokens,
		backdateRevocations,
		warnings,
	};
}

test("a ban invalidates offline OAuth access and refresh even after a lift", async () => {
	let event: Awaited<ReturnType<typeof latestBanEvent>>;
	const t = await setup(CLIENT_ID, async () => event);
	await t.seedRefreshToken("offline");
	const response = await t.refresh("offline");
	expect(response.status).toBe(200);
	const tokens = z
		.object({ access_token: z.string(), refresh_token: z.string() })
		.parse(await response.json());
	const userInfo = () =>
		t.auth.handler(
			new Request(`${API_URL}/api/auth/oauth2/userinfo`, {
				headers: { authorization: `Bearer ${tokens.access_token}` },
			}),
		);
	expect((await userInfo()).status).toBe(200);
	for (const banned of [true, false]) {
		event = { banned, id: banned ? 1 : 2, createdAt: new Date() };
		expect((await userInfo()).status).toBe(401);
		expect(await (await t.refresh(tokens.refresh_token)).json()).toMatchObject({
			error: "invalid_grant",
		});
	}
});

test("a loopback MCP registration can omit the application type", async () => {
	const { auth } = await setup();
	const register = (applicationType?: string) =>
		auth.handler(
			new Request(`${API_URL}/api/auth/oauth2/register`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					client_name: "Local MCP",
					redirect_uris: ["http://127.0.0.1:54321/flow"],
					grant_types: ["authorization_code", "refresh_token"],
					token_endpoint_auth_method: "none",
					application_type: applicationType,
				}),
			}),
		);
	const inferred = await register();
	expect(inferred.status).toBe(201);
	expect(await inferred.json()).toMatchObject({ application_type: "native" });
	const web = await register("web");
	expect(await web.json()).toMatchObject({ error: "invalid_redirect_uri" });
});

describe("OAuth resource binding", () => {
	async function refreshToken(response: Response) {
		expect(response.status).toBe(200);
		return z
			.object({ refresh_token: z.string().min(1) })
			.parse(await response.json()).refresh_token;
	}

	async function expectInvalidTarget(response: Response) {
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ error: "invalid_target" });
	}

	test("a product code cannot be exchanged for an admin token", async () => {
		const t = await setup();
		const exchange = await t.authorize(API_URL);
		await expectInvalidTarget(await exchange(ADMIN_URL));
	});

	test("omitting the resource at authorization cannot grant admin access", async () => {
		const t = await setup();
		const exchange = await t.authorize();
		await expectInvalidTarget(await exchange(ADMIN_URL));
	});

	test("a new grant without a resource does not inherit the legacy CLI fallback", async () => {
		const t = await setup();
		const exchange = await t.authorize();
		const token = await refreshToken(await exchange());
		await expectInvalidTarget(await t.refresh(token, API_URL));
	});

	test("an admin grant cannot be refreshed for the product API", async () => {
		const t = await setup("registered-client");
		const exchange = await t.authorize(ADMIN_URL);
		const token = await refreshToken(await exchange(ADMIN_URL));
		await expectInvalidTarget(await t.refresh(token, API_URL));
		expect((await t.refresh(token, ADMIN_URL)).status).toBe(200);
	});

	test("rotation preserves the authorized resource", async () => {
		const t = await setup("registered-client");
		const exchange = await t.authorize(API_URL);
		const first = await refreshToken(await exchange(API_URL));
		const second = await refreshToken(await t.refresh(first));
		await expectInvalidTarget(await t.refresh(second, ADMIN_URL));
	});

	test("a legacy CLI refresh token is limited to the product API", async () => {
		const t = await setup();
		await t.seedRefreshToken("legacy");
		await expectInvalidTarget(await t.refresh("legacy", ADMIN_URL));
		expect((await t.refresh("legacy")).status).toBe(200);
	});

	test("a legacy third-party refresh token cannot select a resource", async () => {
		const t = await setup("registered-client");
		await t.seedRefreshToken("unbound");
		await expectInvalidTarget(await t.refresh("unbound", ADMIN_URL));
	});
});

describe("@better-auth/oauth-provider refresh reuse grace patch", () => {
	test("is registered for the installed version", () => {
		const installed = JSON.parse(
			readFileSync(
				join(
					import.meta.dir,
					"../node_modules/@better-auth/oauth-provider/package.json",
				),
				"utf8",
			),
		).version;
		const patched = JSON.parse(
			readFileSync(join(repoRoot, "package.json"), "utf8"),
		).patchedDependencies;
		expect(patched[`@better-auth/oauth-provider@${installed}`]).toBeString();
	});

	test("a just-rotated token sent again is rejected without revoking the user's other tokens", async () => {
		const t = await setup();
		await t.seedRefreshToken("machine-a");
		await t.seedRefreshToken("machine-b");

		expect((await t.refresh("machine-a")).status).toBe(200);
		const reuse = await t.refresh("machine-a");

		expect(reuse.status).toBe(400);
		expect(await reuse.json()).toMatchObject({ error: "invalid_grant" });
		expect(t.liveTokens()).toBe(2);
		expect(
			t.warnings.filter((m) => m.includes("oauth-refresh-reuse-grace")),
		).toHaveLength(1);
		expect((await t.refresh("machine-b")).status).toBe(200);
	});

	test("reuse after the grace window still revokes every token of the user", async () => {
		const t = await setup();
		await t.seedRefreshToken("machine-a");
		await t.seedRefreshToken("machine-b");

		expect((await t.refresh("machine-a")).status).toBe(200);
		t.backdateRevocations(GRACE_MS + 1);

		expect((await t.refresh("machine-a")).status).toBe(400);
		expect(t.liveTokens()).toBe(0);
		expect((await t.refresh("machine-b")).status).toBe(400);
	});

	test("late reuse revokes the family even with a different target", async () => {
		const t = await setup();
		await t.seedRefreshToken("machine-a");
		expect((await t.refresh("machine-a")).status).toBe(200);
		t.backdateRevocations(GRACE_MS + 1);
		const reuse = await t.refresh("machine-a", ADMIN_URL);
		expect(await reuse.json()).toMatchObject({ error: "invalid_grant" });
		expect(t.liveTokens()).toBe(0);
	});

	test("clients stop retrying an unknown refresh before the grace window ends", () => {
		expect(REFRESH_TIMINGS.retryWindowMs).toBeLessThan(GRACE_MS);
	});
});
