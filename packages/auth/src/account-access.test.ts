import { expect, test } from "bun:test";
import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { bearer, jwt } from "better-auth/plugins";
import {
	acceptsUserToken,
	accountSessionOptions,
	accountTokenClaims,
	guardCredentials,
	sessionCreationGuard,
} from "./account-access";
import { jwtHeaderOverHttp } from "./lib/jwt-header-over-http";
import { nullOnRejectedApiKey } from "./lib/rejected-api-key";

async function setup() {
	const rows = {
		user: [],
		session: [],
		account: [],
		verification: [],
		apikey: [],
		jwks: [],
	};
	const options = {
		secret: "synthetic-secret-at-least-thirty-two-characters",
		baseURL: "http://localhost:3000",
		emailAndPassword: { enabled: true },
		logger: { disabled: true },
	};
	const legacy = betterAuth({
		...options,
		database: memoryAdapter(rows),
		session: { cookieCache: { enabled: true, maxAge: 300 } },
	});
	const body = {
		email: "user@example.test",
		password: "test-password",
		name: "User",
	};
	const signedIn = await legacy.api.signUpEmail({ body, returnHeaders: true });
	const cookie = signedIn.headers
		.getSetCookie()
		.map((value) => value.split(";")[0])
		.join("; ");
	expect(cookie).toContain("session_data=");
	const headers = new Headers({ cookie });
	const userId = signedIn.response.user.id;
	const events = new Map<
		string,
		{ id: number; banned: boolean; createdAt: Date }
	>();
	const lookup = async (id: string) => events.get(id);
	const auth = betterAuth({
		...options,
		database: guardCredentials(memoryAdapter(rows), lookup),
		session: accountSessionOptions,
		databaseHooks: {
			session: { create: { before: sessionCreationGuard(lookup) } },
		},
		plugins: [
			bearer(),
			jwtHeaderOverHttp(jwt()),
			apiKey({ enableSessionForAPIKeys: true, rateLimit: { enabled: false } }),
		],
	});
	const ban = () =>
		events.set(userId, { id: 1, banned: true, createdAt: new Date() });
	const lift = () =>
		events.set(userId, { id: 2, banned: false, createdAt: new Date() });
	return { auth, legacy, headers, rows, body, userId, ban, lift, lookup };
}

test("a real pre-deploy cookie cache cannot authorize a revoked session, even after lift", async () => {
	const { auth, legacy, headers, rows, userId, ban, lift } = await setup();
	expect((await auth.api.getSession({ headers }))?.user.id).toBe(userId);
	const httpSession = () =>
		auth.handler(
			new Request("http://localhost:3000/api/auth/get-session", { headers }),
		);
	expect((await httpSession()).headers.has("set-auth-jwt")).toBeTrue();
	ban();
	expect(await auth.api.getSession({ headers })).toBeNull();
	rows.session.length = 0;
	expect((await legacy.api.getSession({ headers }))?.user.id).toBe(userId);
	lift();
	expect(await auth.api.getSession({ headers })).toBeNull();
	const response = await httpSession();
	expect(await response.json()).toBeNull();
	expect(response.headers.has("set-auth-jwt")).toBeFalse();
});

test("ban denies password and provider session creation until fresh login", async () => {
	const { auth, body, userId, ban, lift } = await setup();
	ban();
	await expect(auth.api.signInEmail({ body })).rejects.toMatchObject({
		status: "FORBIDDEN",
	});
	const { internalAdapter } = await auth.$context;
	await expect(internalAdapter.createSession(userId)).rejects.toMatchObject({
		status: "FORBIDDEN",
	});
	lift();
	const login = await auth.api.signInEmail({ body });
	const headers = new Headers({ authorization: `Bearer ${login.token}` });
	expect((await auth.api.getSession({ headers }))?.user.id).toBe(userId);
});

test("API key session shortcut and direct verification both deny a retained key", async () => {
	const { auth, userId, ban, lift } = await setup();
	const { key } = await auth.api.createApiKey({
		body: { userId, name: "test" },
	});
	const headers = new Headers({ "x-api-key": key });
	const session = () => nullOnRejectedApiKey(auth.api.getSession({ headers }));
	expect((await session())?.user.id).toBe(userId);
	ban();
	expect(await session()).toBeNull();
	expect((await auth.api.verifyApiKey({ body: { key } })).valid).toBeFalse();
	lift();
	expect(await session()).toBeNull();
});

test("only newly minted user JWTs work after a lift", async () => {
	const { userId: sub, ban, lift, lookup } = await setup();
	const original = { sub, ...(await accountTokenClaims(sub, lookup)) };
	expect(await acceptsUserToken(original, lookup)).toBeTrue();
	ban();
	await expect(accountTokenClaims(sub, lookup)).rejects.toMatchObject({
		status: "FORBIDDEN",
	});
	expect(await acceptsUserToken(original, lookup)).toBeFalse();
	expect(await acceptsUserToken({ sub: "peer" }, lookup)).toBeTrue();
	lift();
	expect(await acceptsUserToken(original, lookup)).toBeFalse();
	expect(
		await acceptsUserToken(
			{ sub, ...(await accountTokenClaims(sub, lookup)) },
			lookup,
		),
	).toBeTrue();
});
