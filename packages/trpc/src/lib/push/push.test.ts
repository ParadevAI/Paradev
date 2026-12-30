import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { db, dbWs } from "@superset/db/client";
import type { AgentAttentionReport } from "@superset/shared/agent-attention";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import { posthog } from "../analytics";
import { pushAgentAttention } from "./agent-attention";
import {
	createExpoPushSender,
	type PushMessage,
	type PushSender,
} from "./expo-push";
import { checkPushReceipts } from "./receipts";

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, {
	select: local.select.bind(local),
	selectDistinct: local.selectDistinct.bind(local),
	delete: local.delete.bind(local),
});
stub(dbWs, { transaction: local.transaction.bind(local) });

let flagOn = true;
stub(posthog, { isFeatureEnabled: async () => flagOn });

const { pushRouter } = await import("../../router/push");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const id = (n: number) =>
	`c0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(1);
const WORKSPACE = id(2);
const [OWNER, FOLLOWER, STRANGER, LEFT] = [id(11), id(12), id(13), id(14)];
const token = (name: string) => `ExponentPushToken[${name}]`;

const as = (userId: string) =>
	createCallerFactory(createTRPCRouter({ push: pushRouter }))(
		createTRPCContext({
			session: { user: { id: userId }, session: {} } as never,
			auth: {} as never,
			headers: new Headers(),
			sandboxCaller: null,
		}),
	).push;

const register = (
	userId: string,
	name: string,
	{ device = 100, follows = [] as string[], locale = "en" } = {},
) =>
	as(userId).registerDevice({
		deviceId: id(device),
		token: token(name),
		locale,
		followedWorkspaceIds: follows,
	});

const devices = async () =>
	(
		await pg.query<{ user_id: string; device_id: string; token: string }>(
			"SELECT user_id, device_id, token FROM push_devices ORDER BY token",
		)
	).rows;

beforeAll(async () => {
	await pg.exec(`
		CREATE SCHEMA auth;
		CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, deletion_requested_at timestamp);
		CREATE TABLE auth.members (organization_id uuid, user_id uuid);
		CREATE TABLE auth.team_members (team_id uuid, user_id uuid);
		CREATE TABLE cloud_workspace_shares (id uuid DEFAULT gen_random_uuid(), cloud_workspace_id uuid, user_id uuid, team_id uuid);
		INSERT INTO auth.users (id, email) VALUES ('${OWNER}', 'o@x'), ('${FOLLOWER}', 'f@x'), ('${STRANGER}', 's@x'), ('${LEFT}', 'l@x');
		INSERT INTO auth.members VALUES ('${ORG}', '${OWNER}'), ('${ORG}', '${FOLLOWER}'), ('${ORG}', '${STRANGER}');
	`);
	await pg.exec(
		readFileSync(
			new URL("../../../../db/drizzle/0238_push_devices.sql", import.meta.url),
			"utf8",
		),
	);
});

let pushed: PushMessage[] = [];
beforeEach(() => {
	flagOn = true;
	pushed = [];
});
afterEach(() => pg.exec("DELETE FROM push_devices"));

const accepts: PushSender = {
	send: async (messages) => {
		pushed.push(...messages);
		return messages.map(({ to }) => ({ status: "ok", receiptId: `r-${to}` }));
	},
	deadReceipts: async () => new Set(),
};

const notify = (
	visibility: "org" | "just_me",
	{
		sender = accepts,
		report = { reason: "finished", terminalId: "t1" } as AgentAttentionReport,
		queueReceipts = async () => {},
	}: Partial<Parameters<typeof pushAgentAttention>[0]> = {},
) =>
	pushAgentAttention({
		workspace: {
			id: WORKSPACE,
			organizationId: ORG,
			name: "Fix login",
			visibility,
			createdByUserId: OWNER,
		},
		report,
		sender,
		queueReceipts,
		bodyFor: async (locale) => `body in ${locale}`,
	});

const recipients = () => pushed.map(({ to }) => to).sort();

test("the creator and members who pinned the workspace get a push in their phone's language", async () => {
	await register(OWNER, "owner", { locale: "ja-JP" });
	await register(FOLLOWER, "follower", { follows: [WORKSPACE] });
	await register(STRANGER, "stranger", { follows: [id(99)] });
	await register(LEFT, "left", { follows: [WORKSPACE] });
	await notify("org");
	expect(recipients()).toEqual([token("follower"), token("owner")]);
	expect(pushed.find(({ to }) => to === token("owner"))).toMatchObject({
		title: "Fix login",
		body: "body in ja",
		data: { workspaceId: WORKSPACE, terminalId: "t1", organizationId: ORG },
	});
});

test("a pin does not reveal a private workspace, and a share does", async () => {
	await register(FOLLOWER, "follower", { follows: [WORKSPACE] });
	await notify("just_me");
	expect(recipients()).toEqual([]);
	await pg.exec(
		`INSERT INTO cloud_workspace_shares (cloud_workspace_id, user_id) VALUES ('${WORKSPACE}', '${FOLLOWER}')`,
	);
	await notify("just_me");
	expect(recipients()).toEqual([token("follower")]);
	await pg.exec("DELETE FROM cloud_workspace_shares");
});

test("nobody gets a push while the flag is off", async () => {
	flagOn = false;
	await register(OWNER, "owner");
	await notify("org");
	expect(pushed).toEqual([]);
});

test("a token refused at the send or named dead in its receipt is dropped", async () => {
	await register(OWNER, "gone", { device: 100 });
	await register(OWNER, "later", { device: 101 });
	await register(OWNER, "fine", { device: 102 });
	let queued: { receiptId: string; token: string }[] = [];
	const sender = createExpoPushSender((async (
		url: string,
		init: RequestInit,
	) => {
		const body = JSON.parse(String(init.body));
		const dead = {
			status: "error",
			message: "gone",
			details: { error: "DeviceNotRegistered" },
		};
		return Response.json({
			data: url.endsWith("/send")
				? body.map(({ to }: { to: string }) =>
						to === token("gone") ? dead : { status: "ok", id: `r-${to}` },
					)
				: {
						[`r-${token("later")}`]: dead,
						[`r-${token("fine")}`]: { status: "ok" },
					},
		});
	}) as unknown as typeof fetch);
	await notify("org", {
		sender,
		queueReceipts: async (deliveries) => {
			queued = deliveries;
		},
	});
	expect((await devices()).map((row) => row.token)).toEqual([
		token("fine"),
		token("later"),
	]);
	await checkPushReceipts({ deliveries: queued }, sender);
	expect((await devices()).map((row) => row.token)).toEqual([token("fine")]);
});

test("a phone keeps one row per user, follows its token to the next account, and only its owner removes it", async () => {
	await register(OWNER, "first");
	await register(OWNER, "refreshed");
	expect(await devices()).toEqual([
		{ user_id: OWNER, device_id: id(100), token: token("refreshed") },
	]);
	await register(FOLLOWER, "refreshed");
	expect((await devices()).map((row) => row.user_id)).toEqual([FOLLOWER]);
	await as(OWNER).unregisterDevice({ deviceId: id(100) });
	expect(await devices()).toHaveLength(1);
	await as(FOLLOWER).unregisterDevice({ deviceId: id(100) });
	expect(await devices()).toEqual([]);
});
