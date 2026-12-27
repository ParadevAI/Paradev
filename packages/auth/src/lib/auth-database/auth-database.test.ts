import { expect, test } from "bun:test";
import {
	consumeClientAssertion,
	oauthProvider,
} from "@better-auth/oauth-provider";
import * as schema from "@superset/db/schema";
import { betterAuth } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import { drizzle, type RemoteCallback } from "drizzle-orm/pg-proxy";
import { createAuthDatabase } from "./auth-database";

function setup(query: RemoteCallback, runtime: "standard" | "sso") {
	const http = drizzle(query, { schema, casing: "snake_case" });
	const pool = drizzle(query, { schema, casing: "snake_case" });
	pool.transaction = async () => {
		throw new Error("pool unavailable");
	};
	return {
		baseURL: "http://localhost:3000",
		secret: "auth-database-test-secret-0123456789",
		...createAuthDatabase(http, pool, runtime),
	};
}

test("a pool failure stops SSO before any writes", async () => {
	const { adapter } = await betterAuth(setup(async () => ({ rows: [] }), "sso"))
		.$context;
	await expect(
		adapter.transaction(async () => {
			throw new Error("ran outside the pool");
		}),
	).rejects.toThrow("pool unavailable");
});

test("standard auth keeps autocommit when the pool is unavailable", async () => {
	const { adapter } = await betterAuth(
		setup(async () => ({ rows: [[1]] }), "standard"),
	).$context;
	const count = await adapter.transaction((tx) => tx.count({ model: "user" }));
	expect(count).toBe(1);
});

test("repeat reservations send the same UUID to the verification primary key", async () => {
	const ids: string[] = [];
	const { internalAdapter } = await betterAuth(
		setup(async (sql, params) => {
			expect(sql).toContain('insert into "auth"."verifications"');
			ids.push(params[0]);
			return { rows: [params] };
		}, "sso"),
	).$context;
	const reservation = {
		identifier: "saml-used-assertion:example",
		value: "used",
		expiresAt: new Date(Date.now() + 60_000),
	};
	await internalAdapter.reserveVerificationValue(reservation);
	await internalAdapter.reserveVerificationValue(reservation);
	expect(ids[0]).toMatch(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
	expect(ids[1]).toBe(ids[0]);
});

test("OAuth assertion keys stay compatible with already running servers", async () => {
	const options = {
		loginPage: "/login",
		consentPage: "/consent",
		silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
	};
	const checkAssertion = createAuthEndpoint(
		"/check-assertion",
		{ method: "POST" },
		async (ctx) => {
			await consumeClientAssertion(ctx, options, {
				namespace: "private_key_jwt:example",
				expectedAudience: ctx.context.baseURL,
				payload: {
					aud: ctx.context.baseURL,
					exp: Math.floor(Date.now() / 1000) + 60,
					jti: "unique-id",
				},
			});
			return ctx.json({ ok: true });
		},
	);
	const ids: string[] = [];
	const auth = betterAuth({
		...setup(async (sql, params) => {
			expect(sql).toContain('insert into "auth"."oauth_client_assertions"');
			ids.push(params[0]);
			return { rows: [params] };
		}, "standard"),
		plugins: [
			jwt(),
			oauthProvider(options),
			{ id: "test-assertion", endpoints: { checkAssertion } },
		],
	});
	await auth.api.checkAssertion();
	expect(ids).toEqual(["tT98aXq5sclK9ptn3OlL5iIPzAE9w5LJ"]);
});
