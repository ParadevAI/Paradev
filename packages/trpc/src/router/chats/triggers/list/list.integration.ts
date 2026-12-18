import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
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
const { devTriggerEvents, devTriggerEventsQuery, devTriggers } = await import(
	"."
);

const ORG = crypto.randomUUID();
const ME = crypto.randomUUID();
const PEOPLE = [ME];
const suffix = Date.now();

const query = (input: object = {}) => devTriggerEventsQuery.parse(input);

const refused = (call: Promise<unknown>) =>
	call.then(
		() => "OK",
		(error: { status?: number }) => error.status,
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
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Triggers Org", slug: `triggers-org-${suffix}` });
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `triggers-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		PEOPLE.map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
	await dbWs.$client.end?.().catch(() => {});
});

test("a Dev's triggers are its own in the chat, with its events today and what its background session did last", async () => {
	const { group, dev } = await chat("Mine", [ME]);
	const [other] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "added",
			name: "Other",
			color: "#F2B23E",
			groupId: group.id,
		})
		.returning();
	const row = await trigger(group.id, dev.id, at(0), true);
	await trigger(group.id, other?.id ?? "", at(0));
	await events(row, [{ receivedAt: at(1) }, { receivedAt: at(2) }]);
	await db.insert(chatsTurns).values({
		agentId: dev.id,
		groupId: group.id,
		triggerId: row.id,
		status: "ended",
		startedAt: at(3),
		endedAt: at(4),
		answer: "Answered both comments.",
	});

	expect(await devTriggers(dev.id, group.id, at(30))).toEqual([
		{
			id: row.id,
			kind: "task_comments",
			title: "Task updates",
			instructions: "Answer questions",
			paused: true,
			eventsToday: 2,
			running: false,
			lastEndedAt: at(4).toISOString(),
			lastText: "Answered both comments.",
		},
	]);
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});

test("a trigger's events come newest first, with their task, author and batch, and filter by status", async () => {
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

	const page = await devTriggerEvents(
		dev.id,
		group.id,
		query({ trigger: row.id }),
	);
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
	const handledOnly = await devTriggerEvents(
		dev.id,
		group.id,
		query({ status: "handled" }),
	);
	expect(handledOnly.items.map((item) => item.id)).toEqual([handled?.id]);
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

	const first = await devTriggerEvents(dev.id, group.id, query({ limit: 2 }));
	await events(row, [{ receivedAt: at(4) }]);
	const second = await devTriggerEvents(
		dev.id,
		group.id,
		query({ limit: 2, cursor: first.nextCursor ?? "" }),
	);

	expect([...first.items, ...second.items].map((item) => item.id)).toEqual(
		expected,
	);
	expect(second.nextCursor).toBeNull();
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});

test("another Dev's trigger and its events stay out of reach; a cursor that can't be read is refused", async () => {
	const { group, dev } = await chat("Apart", [ME]);
	const [other] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "added",
			name: "Other",
			color: "#F2B23E",
			groupId: group.id,
		})
		.returning();
	const mine = await trigger(group.id, dev.id, at(0));
	const theirs = await trigger(group.id, other?.id ?? "", at(0));
	const [own] = await events(mine, [{ receivedAt: at(1) }]);
	await events(theirs, [{ receivedAt: at(2) }]);

	const page = await devTriggerEvents(dev.id, group.id, query());
	expect(page.items.map((item) => item.id)).toEqual([own?.id]);
	expect(
		await refused(
			devTriggerEvents(dev.id, group.id, query({ trigger: theirs.id })),
		),
	).toBe(404);
	expect(
		await refused(
			devTriggerEvents(dev.id, group.id, query({ cursor: "not a cursor" })),
		),
	).toBe(400);
	await db.delete(chatsGroups).where(eq(chatsGroups.id, group.id));
});
