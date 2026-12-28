import { expect, test } from "bun:test";
import { auth } from "@superset/auth/server";
import { db } from "@superset/db/client";
import { McpUnauthorizedError, resolveMcpContext } from "@superset/mcp/auth";
import { CLI_OAUTH_CLIENT_IDS } from "@superset/shared/constants";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { POST } from "@/app/api/auth/validate-bearer/route";
import { env } from "@/env";
import { stub } from "../../test/stub";
import { createContext } from "./context";

const userId = crypto.randomUUID();
const apiUrl = env.NEXT_PUBLIC_API_URL;
const { publicKey, privateKey } = await generateKeyPair("RS256");
const key = {
	...(await exportJWK(publicKey)),
	kid: "local-test",
	alg: "RS256",
};
let event: { id: number; banned: boolean; createdAt: Date } | undefined;
let keysAvailable = false;
stub(globalThis, {
	fetch: async (input: URL | string) => {
		if (String(input) !== `${apiUrl}/api/auth/jwks`)
			throw Error("unexpected request");
		if (!keysAvailable) return new Response(null, { status: 503 });
		return Response.json({ keys: [key] });
	},
});
stub(auth.api, { getSession: async () => null });
stub(db.query.users, { findFirst: async () => ({ id: userId }) });
stub(db.query.accountBanEvents, { findFirst: async () => event });

async function request(accessVersion?: number) {
	const token = await new SignJWT({
		sub: userId,
		azp: CLI_OAUTH_CLIENT_IDS[0],
		organizationIds: ["org"],
		accessVersion,
	})
		.setProtectedHeader({ alg: "RS256", kid: key.kid })
		.setIssuer(apiUrl)
		.setAudience(apiUrl)
		.setExpirationTime("1h")
		.sign(privateKey);
	return new Request(apiUrl, { headers: { authorization: `Bearer ${token}` } });
}

test("signed CLI tokens are denied by tRPC, MCP and Worker authorization across a ban and lift", async () => {
	const context = (req: Request) =>
		createContext({ req, resHeaders: new Headers() });
	const old = await request();
	expect((await POST(old)).status).toBe(503);
	keysAvailable = true;
	expect((await context(old)).session?.user.id).toBe(userId);
	expect((await POST(old)).status).toBe(204);
	for (const banned of [true, false]) {
		event = { id: banned ? 1 : 2, banned, createdAt: new Date() };
		expect((await context(old)).session).toBeNull();
		expect((await POST(old)).status).toBe(401);
		await expect(
			resolveMcpContext(old, { apiUrl, relayUrl: apiUrl, realtimeUrl: apiUrl }),
		).rejects.toBeInstanceOf(McpUnauthorizedError);
	}
	const fresh = await request(2);
	expect((await context(fresh)).session?.user.id).toBe(userId);
	expect((await POST(fresh)).status).toBe(204);
});
