import { beforeEach, expect, test } from "bun:test";
import { adminMcpUrl, auth } from "@superset/auth/server";
import { db } from "@superset/db/client";
import * as verifyJwt from "@superset/shared/verify-jwt";
import * as accountPurge from "@superset/trpc/account-purge";
import { env } from "@/env";
import { createContext } from "@/trpc/context";
import { stub } from "../../../../../test/stub";
import { POST } from "./route";

const staffId = crypto.randomUUID();
const targetId = crypto.randomUUID();
const apiUrl = env.NEXT_PUBLIC_API_URL;
let staffRows: { userId: string }[] = [];
let ban: { id: number; banned: boolean; createdAt: Date } | undefined;
let purged: string[] = [];

const audienceOf = (token: string) =>
	decodeURIComponent(token.split(".")[1] ?? "");

stub(verifyJwt, {
	verifyUserBearer: async (
		token: string,
		_authUrl: string,
		accepted: string[],
	) =>
		accepted.includes(audienceOf(token))
			? { sub: staffId, azp: "registered-client" }
			: null,
});
stub(auth.api, { getSession: async () => null });
stub(db.query.users, { findFirst: async () => ({ id: staffId }) });
stub(db.query.accountBanEvents, { findFirst: async () => ban });
stub(db, {
	select: () => ({
		from: () => ({ where: () => ({ limit: async () => staffRows }) }),
	}),
});
stub(accountPurge, {
	purgeAccount: async (userId: string) => {
		purged.push(userId);
	},
});

function request(audience: string) {
	const token = `header.${encodeURIComponent(audience).replaceAll(".", "%2E")}.signature`;
	return new Request(`${apiUrl}/api/admin/purge-account`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
		body: JSON.stringify({ userId: targetId }),
	});
}

const adminMcp = adminMcpUrl ?? "";

beforeEach(() => {
	staffRows = [{ userId: staffId }];
	ban = undefined;
	purged = [];
});

test("a staff member's admin MCP token purges the account", async () => {
	expect((await POST(request(adminMcp))).status).toBe(200);
	expect(purged).toEqual([targetId]);
});

test("a token for another audience, a suspended caller and a caller who is not staff purge nothing", async () => {
	expect((await POST(request(apiUrl))).status).toBe(401);
	ban = { id: 1, banned: true, createdAt: new Date() };
	expect((await POST(request(adminMcp))).status).toBe(401);
	ban = undefined;
	staffRows = [];
	expect((await POST(request(adminMcp))).status).toBe(403);
	expect(purged).toEqual([]);
});

test("an admin MCP token opens nothing else in the API", async () => {
	const context = await createContext({
		req: request(adminMcp),
		resHeaders: new Headers(),
	});
	expect(context.session).toBeNull();
});
