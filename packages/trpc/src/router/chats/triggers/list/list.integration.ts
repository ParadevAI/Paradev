import { afterAll, beforeAll, expect, test } from "bun:test";
import { stub } from "../../../../../test/stub";

const { db, dbWs } = await import("@superset/db/client");
const { posthog } = await import("../../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsTriggerBatches,
	chatsTriggerEvents,
	chatsTriggers,
	chatsTurns,
	members,
	organizations,
	taskStatuses,
	tasks,
	users,
} = await import("@superset/db/schema");
const { eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../../trpc");

const ORG = crypto.randomUUID();
const OTHER_ORG = crypto.randomUUID();
const ME = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const PEOPLE = [ME, OUTSIDER];
const suffix = Date.now();

const callerFor = (userId: string) =>
	createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	).chats;
const me = callerFor(ME);
const outsider = callerFor(OUTSIDER);

const code = (call: Promise<unknown>) =>
	call.then(
		() => "OK",
		(error: { code?: string }) => error.code,
	);

const at = (minute: number) => new Date(Date.UTC(2026, 0, 5, 10, minute));

async function chat(title: string, people: string[], organizationId = ORG) {
	const [group] = await db
		.insert(chatsGroups)
		.values({ organizationId, kind: "group", title })
		.returning();
	if (!group) throw new Error("no group");
	if (people.length > 0) {
		await db
			.insert(chatsGroupMembers)
			.values(people.map((userId) => ({ groupId: group.id, userId })));
	}
	const [dev] = await db
		.insert(chatsAgents)
		.values({
			organizationId,
			kind: "group",
			name: `${title} Dev`,
			color: "#F2B23E",
			groupId: group.id,
		})
		.returning();
	if (!dev) throw new Error("no dev");
	return { group, dev };
}

async function trigger(
	groupId: string,
	agentId: string,
	createdAt: Date,
	paused = false,
) {
	const [row] = await db
		.insert(chatsTriggers)
		.values({
			groupId,
			agentId,
			kind: "task_comments",
			title: "Task updates",
			instructions: "Answer questions",
			paused,
			createdAt,
		})
		.returning();
	if (!row) throw new Error("no trigger");
	return row;
}

async function events(
	row: { id: string; agentId: string },
	list: {
		receivedAt: Date;
		status?: "pending" | "handled" | "dropped" | "capped";
		taskId?: string;
		byUserId?: string;
		batchId?: string;
	}[],
) {
	return db
		.insert(chatsTriggerEvents)
		.values(
			list.map((event, index) => ({
				triggerId: row.id,
				agentId: row.agentId,
				deliveryId: crypto.randomUUID(),
				title: `Event ${index}`,
				subtitle: "a comment",
				payload: {},
				status: event.status ?? "pending",
				taskId: event.taskId ?? null,
				byUserId: event.byUserId ?? null,
				batchId: event.batchId ?? null,
				receivedAt: event.receivedAt,
			})),
		)
		.returning();
}

beforeAll(async () => {
	await db.insert(organizations).values([
		{ id: ORG, name: "Triggers Org", slug: `triggers-org-${suffix}` },
		{ id: OTHER_ORG, name: "Other Org", slug: `triggers-other-${suffix}` },
	]);
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `triggers-${index}-${suffix}@example.com`,
			organizationIds: [ORG, OTHER_ORG],
		})),
	);
	await db.insert(members).values(
		[ORG, OTHER_ORG].flatMap((organizationId) =>
			PEOPLE.map((userId) => ({
				id: crypto.randomUUID(),
				organizationId,
				userId,
				role: "member",
				createdAt: new Date(),
			})),
		),
	);
});

afterAll(async () => {
	await db
		.delete(organizations)
		.where(inArray(organizations.id, [ORG, OTHER_ORG]));
	await db.delete(users).where(inArray(users.id, PEOPLE));
	await dbWs.$client.end?.().catch(() => {});
});

test("lists the triggers of the caller's chats in the organization, newest first", async () => {
	const launch = await chat("Launch", [ME]);
	const ops = await chat("Ops", [ME]);
	const hidden = await chat("Hidden", [OUTSIDER]);
	const elsewhere = await chat("Elsewhere", [ME], OTHER_ORG);
	const older = await trigger(launch.group.id, launch.dev.id, at(1));
	const newer = await trigger(ops.group.id, ops.dev.id, at(2), true);
	await trigger(hidden.group.id, hidden.dev.id, at(3));
	await trigger(elsewhere.group.id, elsewhere.dev.id, at(4));
	await events(older, [{ receivedAt: new Date() }, { receivedAt: at(0) }]);

	const page = await me.triggersList({ organizationId: ORG });

	expect(page.items.map((item) => item.id)).toEqual([newer.id, older.id]);
	expect(page.nextCursor).toBeNull();
	expect(page.items[1]).toEqual({
		id: older.id,
		kind: "task_comments",
		title: "Task updates",
		instructions: "Answer questions",
		paused: false,
		chat: { id: launch.group.id, title: "Launch" },
		dev: { id: launch.dev.id, name: "Launch Dev" },
		eventsToday: 1,
		createdAt: at(1).toISOString(),
	});
	await db
		.delete(chatsGroups)
		.where(
			inArray(chatsGroups.id, [
				launch.group.id,
				ops.group.id,
				hidden.group.id,
				elsewhere.group.id,
			]),
		);
});

test("filters triggers by chat, Dev and paused", async () => {
	const a = await chat("A", [ME]);
	const b = await chat("B", [ME]);
	const inA = await trigger(a.group.id, a.dev.id, at(1));
	const inB = await trigger(b.group.id, b.dev.id, at(2), true);
	const ids = async (input: object) =>
		(await me.triggersList({ organizationId: ORG, ...input })).items.map(
			(item) => item.id,
		);

	expect(await ids({ groupId: a.group.id })).toEqual([inA.id]);
	expect(await ids({ devId: b.dev.id })).toEqual([inB.id]);
	expect(await ids({ paused: true })).toEqual([inB.id]);
	expect(await ids({ paused: false })).toEqual([inA.id]);
	await db
		.delete(chatsGroups)
		.where(inArray(chatsGroups.id, [a.group.id, b.group.id]));
});

test("pages through triggers with a cursor", async () => {
	const rows = [];
	const made = [];
	for (let index = 0; index < 3; index++) {
		const one = await chat(`Page ${index}`, [ME]);
		made.push(one.group.id);
		rows.push(await trigger(one.group.id, one.dev.id, at(index)));
	}

	const first = await me.triggersList({ organizationId: ORG, limit: 2 });
	expect(first.items.map((item) => item.id)).toEqual([
		rows[2]?.id,
		rows[1]?.id,
	]);
	const second = await me.triggersList({
		organizationId: ORG,
		limit: 2,
		cursor: first.nextCursor ?? "",
	});
	expect(second.items.map((item) => item.id)).toEqual([rows[0]?.id]);
	expect(second.nextCursor).toBeNull();
	await db.delete(chatsGroups).where(inArray(chatsGroups.id, made));
});

test("someone outside a chat gets not found for its triggers and events", async () => {
	const { group, dev } = await chat("Private", [ME]);
	const row = await trigger(group.id, dev.id, at(1));
	await events(row, [{ receivedAt: at(2) }]);

	expect(
		await code(
			outsider.triggersList({ organizationId: ORG, groupId: group.id }),
		),
	).toBe("NOT_FOUND");
	expect(
		await code(
			outsider.triggerEventsList({ organizationId: ORG, triggerId: row.id }),
		),
	).toBe("NOT_FOUND");
	expect(
		await code(
			outsider.triggerEventsList({ organizationId: ORG, groupId: group.id }),
		),
	).toBe("NOT_FOUND");
	expect(
		await code(
			me.triggerEventsList({ organizationId: OTHER_ORG, triggerId: row.id }),
		),
	).toBe("NOT_FOUND");
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});

test("lists a trigger's events newest first, with their task, author and batch", async () => {
	const { group, dev } = await chat("Events", [ME]);
	const row = await trigger(group.id, dev.id, at(0));
	const [status] = await db
		.insert(taskStatuses)
		.values({
			organizationId: ORG,
			name: "Backlog",
			color: "#999999",
			type: "backlog",
			position: 0,
		})
		.returning();
	const [task] = await db
		.insert(tasks)
		.values({
			title: "Fix login",
			statusId: status?.id ?? "",
			organizationId: ORG,
			creatorId: ME,
		})
		.returning();
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: dev.id, groupId: group.id })
		.returning();
	await db.insert(chatsTriggerBatches).values({
		id: turn?.id ?? "",
		groupId: group.id,
		triggerId: row.id,
		count: 1,
		outcome: "Answered the question",
	});
	const [handled, pending] = await events(row, [
		{
			receivedAt: at(1),
			status: "handled",
			taskId: task?.id,
			byUserId: ME,
			batchId: turn?.id,
		},
		{ receivedAt: at(2) },
	]);

	const page = await me.triggerEventsList({
		organizationId: ORG,
		triggerId: row.id,
	});
	expect(page.items.map((item) => item.id)).toEqual([pending?.id, handled?.id]);
	expect(page.items[1]).toEqual({
		id: handled?.id ?? "",
		triggerId: row.id,
		title: "Event 0",
		subtitle: "a comment",
		status: "handled",
		action: null,
		task: { id: task?.id ?? "", slug: task?.slug ?? "", title: "Fix login" },
		by: { id: ME, name: "Person 0" },
		receivedAt: at(1).toISOString(),
		batchId: turn?.id ?? "",
		batchOutcome: "Answered the question",
	});
	const ids = async (input: object) =>
		(
			await me.triggerEventsList({
				organizationId: ORG,
				triggerId: row.id,
				...input,
			})
		).items.map((item) => item.id);
	expect(await ids({ status: "handled" })).toEqual([handled?.id]);
	expect(await ids({ since: at(2).toISOString() })).toEqual([pending?.id]);
	expect(await ids({ since: "2026-01-06" })).toEqual([]);
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});

test("pages events by when they came then id, so a new event moves nothing", async () => {
	const { group, dev } = await chat("Paging", [ME]);
	const row = await trigger(group.id, dev.id, at(0));
	const made = await events(row, [
		{ receivedAt: at(1) },
		{ receivedAt: at(2) },
		{ receivedAt: at(2) },
		{ receivedAt: at(3) },
	]);
	const expected = [...made]
		.sort(
			(x, y) =>
				y.receivedAt.getTime() - x.receivedAt.getTime() ||
				(x.id < y.id ? 1 : -1),
		)
		.map((event) => event.id);

	const first = await me.triggerEventsList({
		organizationId: ORG,
		triggerId: row.id,
		limit: 2,
	});
	await events(row, [{ receivedAt: at(4) }]);
	const second = await me.triggerEventsList({
		organizationId: ORG,
		triggerId: row.id,
		limit: 2,
		cursor: first.nextCursor ?? "",
	});

	expect([...first.items, ...second.items].map((item) => item.id)).toEqual(
		expected,
	);
	expect(second.nextCursor).toBeNull();
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});

test("lists the events of every trigger in one chat together", async () => {
	const { group, dev } = await chat("Together", [ME]);
	const [personal] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "added",
			name: "Helper",
			color: "#F2B23E",
			groupId: group.id,
		})
		.returning();
	const one = await trigger(group.id, dev.id, at(0));
	const two = await trigger(group.id, personal?.id ?? "", at(0));
	const [early] = await events(one, [{ receivedAt: at(1) }]);
	const [middle] = await events(two, [{ receivedAt: at(2) }]);
	const [late] = await events(one, [{ receivedAt: at(3) }]);

	const page = await me.triggerEventsList({
		organizationId: ORG,
		groupId: group.id,
	});
	expect(page.items.map((item) => item.id)).toEqual([
		late?.id,
		middle?.id,
		early?.id,
	]);
	expect(
		await code(
			me.triggerEventsList({
				organizationId: ORG,
				groupId: group.id,
				cursor: "not a cursor",
			}),
		),
	).toBe("BAD_REQUEST");
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});
