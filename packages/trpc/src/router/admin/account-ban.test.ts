import { afterAll, beforeAll, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db, dbWs } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import {
	createCallerFactory,
	createTRPCContext,
	createTRPCRouter,
} from "../../trpc";
import { accountBanProcedures } from "./account-ban";

const reapplied: string[] = [];
stub(await import("../../lib/sandbox/reapply-rules"), {
	queueRulesReapply: async ({ userId }: { userId: string }) =>
		reapplied.push(userId),
});
const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(dbWs, { transaction: local.transaction.bind(local) });
stub(db, { select: local.select.bind(local) });
const staff = crypto.randomUUID();
const peer = crypto.randomUUID();
const unverified = crypto.randomUUID();
const userId = crypto.randomUUID();
const email = "target@example.test";
const personal = [
	"auth.oauth_access_tokens",
	"auth.oauth_refresh_tokens",
	"auth.device_codes",
	"agent_credentials",
	"github_user_connections",
];
const staffEmail = "staff@paradev.com";
const input = {
	userId,
	email,
	banned: true,
	version: 0,
	reason: "  internal case  ",
};
function caller(id = staff, address = staffEmail, token = "staff-session") {
	return createCallerFactory(createTRPCRouter(accountBanProcedures))(
		createTRPCContext({
			headers: new Headers(),
			auth: {} as never,
			session: {
				user: { id, email: address, emailVerified: true },
				session: { token, role: "owner" },
			} as never,
		}),
	);
}
beforeAll(async () => {
	await pg.exec(`
	CREATE SCHEMA auth;
	CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_verified boolean default true,deleted_at timestamp,deletion_requested_at timestamp);
	CREATE TABLE auth.sessions(user_id uuid,token text,expires_at timestamp default now()+interval '1 day');
	CREATE TABLE auth.apikeys(reference_id text);
	CREATE TABLE connections(connected_by_user_id uuid,owner_kind text);
	INSERT INTO auth.users(id,email) VALUES ('${staff}','${staffEmail}'), ('${peer}','peer@example.test'), ('${userId}','${email}'), (gen_random_uuid(),'other@SUPERSET.SH');
	INSERT INTO auth.users(id,email,email_verified) VALUES ('${unverified}','test@superset.sh',false);
	INSERT INTO auth.sessions(user_id,token) VALUES ('${unverified}','unverified-session'), ('${staff}','staff-session'), ('${peer}','peer-session'), ('${userId}','target-session');
	INSERT INTO auth.apikeys VALUES ('${peer}'), ('${userId}'), ('shared');
	INSERT INTO connections VALUES ('${userId}','user'), ('${userId}','org'), ('${peer}','user');
	${personal.map((table) => `CREATE TABLE ${table}(user_id uuid); INSERT INTO ${table} VALUES ('${userId}'), ('${peer}');`).join("\n")}
	`);
	for (const migration of [
		"0234_account_ban_events.sql",
		"0235_admin_staff_members.sql",
	]) {
		await pg.exec(
			await Bun.file(
				new URL(`../../../../db/drizzle/${migration}`, import.meta.url),
			).text(),
		);
	}
	await pg.exec(`INSERT INTO admin.staff_members(user_id) VALUES ('${staff}')`);
});
afterAll(async () => {
	await pg.close();
});

test("organization ownership, stale staff claims and delegated tokens cannot authorize bans", async () => {
	for (const actor of [
		caller(peer, "peer@example.test", "peer-session"),
		caller(peer, staffEmail, "peer-session"),
		caller(staff, staffEmail, "api-key"),
		caller(unverified, "test@superset.sh", "unverified-session"),
	]) {
		await expect(actor.setAccountBan(input)).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
		await expect(actor.accountBanStatus({ userId })).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	}
});
test("self and staff targets are protected regardless of email case", async () => {
	const rows = await pg.query<{ id: string; email: string }>(
		"SELECT id,email FROM auth.users WHERE email LIKE '%@SUPERSET.SH' OR email LIKE '%@paradev.com'",
	);
	expect(rows.rows).toHaveLength(2);
	for (const row of rows.rows) {
		await expect(
			caller().setAccountBan({ ...input, userId: row.id, email: row.email }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	}
});
test("rejects a missing target, stale confirmation or blank reason", async () => {
	await expect(
		caller().setAccountBan({ ...input, userId: crypto.randomUUID() }),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
	await expect(
		caller().setAccountBan({ ...input, email: "wrong@example.test" }),
	).rejects.toMatchObject({ code: "CONFLICT" });
	await expect(
		caller().setAccountBan({ ...input, reason: "  " }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
});
test("audit and targeted revocation are atomic and lifting does not restore access", async () => {
	const actor = caller();
	const initial = await actor.accountBanStatus({ userId });
	expect(initial).toEqual({
		userId,
		email,
		protected: false,
		banned: false,
		version: 0,
	});
	await pg.exec(
		"ALTER TABLE auth.account_ban_events ADD CONSTRAINT reject_reason CHECK(reason <> 'secret')",
	);
	await expect(
		actor.setAccountBan({ ...input, reason: "secret" }),
	).rejects.toMatchObject({
		code: "INTERNAL_SERVER_ERROR",
		message: "INTERNAL_SERVER_ERROR",
	});
	expect((await pg.query("SELECT * FROM auth.sessions")).rows).toHaveLength(4);
	const banned = await actor.setAccountBan(input);
	expect(banned.banned).toBeTrue();
	expect(reapplied).toEqual([userId]);
	expect(await actor.accountBanStatus({ userId })).toEqual(banned);
	expect(banned).not.toHaveProperty("reason");
	await expect(actor.setAccountBan(input)).rejects.toMatchObject({
		code: "CONFLICT",
	});
	for (const table of personal)
		expect((await pg.query(`SELECT * FROM ${table}`)).rows).toEqual([
			{ user_id: peer },
		]);
	expect(
		(await pg.query("SELECT token FROM auth.sessions ORDER BY token")).rows,
	).toEqual([
		{ token: "peer-session" },
		{ token: "staff-session" },
		{ token: "unverified-session" },
	]);
	expect((await pg.query("SELECT * FROM auth.apikeys")).rows).toEqual([
		{ reference_id: peer },
		{ reference_id: "shared" },
	]);
	expect(
		(await pg.query("SELECT * FROM connections ORDER BY owner_kind")).rows,
	).toEqual([
		{ connected_by_user_id: userId, owner_kind: "org" },
		{ connected_by_user_id: peer, owner_kind: "user" },
	]);
	await pg.query(
		"INSERT INTO auth.sessions(user_id,token) VALUES ($1,'concurrent-sign-in')",
		[userId],
	);
	const lift = { ...input, version: banned.version, banned: false };
	await expect(
		actor.setAccountBan({ ...lift, reason: " " }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
	const active = await actor.setAccountBan({ ...lift, reason: "cleared" });
	expect(active.banned).toBeFalse();
	await expect(actor.setAccountBan(input)).rejects.toMatchObject({
		code: "CONFLICT",
	});
	const audit = await pg.query(
		"SELECT user_id, actor_id, banned, reason, created_at FROM auth.account_ban_events ORDER BY id",
	);
	expect(audit.rows).toEqual(
		[true, false].map((banned) => ({
			user_id: userId,
			actor_id: staff,
			banned,
			reason: banned ? "internal case" : "cleared",
			created_at: expect.any(Date),
		})),
	);
	expect(
		(
			await pg.query("SELECT token FROM auth.sessions WHERE user_id=$1", [
				userId,
			])
		).rows,
	).toEqual([]);
});
