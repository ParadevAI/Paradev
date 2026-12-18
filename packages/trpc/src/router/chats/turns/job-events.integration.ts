import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsJobs,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, desc, eq } = await import("drizzle-orm");
const { memoryBoxes } = await import("./scripted");
const { handleBoxRequest } = await import("./box-api");
const { generateBoxKeys, signBoxCredential } = await import("./box-tokens");

type JobEvent = import("./job-events").JobEvent;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OTHER_DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const keys = await generateBoxKeys();
const credentials = new Map<string, string>();
const resumed: { token: string; event: JobEvent }[] = [];
const NOW = new Date("2026-12-16T10:00:00Z");
const turns = {
	boxes: memoryBoxes(),
	flags: { isFeatureEnabled: async () => true },
	now: () => NOW,
	turnRuns: {
		start: async () => ({
			outcome: async () => ({ cancelled: true as const }),
		}),
	},
} as never;

const post = (agentId: string, jobId: string, body: unknown) =>
	handleBoxRequest(
		{
			keys,
			turns,
			now: () => NOW,
			resumeJob: async (token, event) => {
				resumed.push({ token, event });
			},
		},
		new Request(`http://api.test/jobs/${jobId}/events`, {
			method: "POST",
			headers: {
				"x-dev-box": credentials.get(agentId) ?? "",
				"content-type": "application/json",
			},
			body: typeof body === "string" ? body : JSON.stringify(body),
		}),
		`/jobs/${jobId}/events`,
	);

const exited = (jobId: string, status: string, exitCode: number | null) => ({
	event: "process/exited",
	params: { processId: jobId, sessionId: "s", status, exitCode },
});

async function runningJob(fields: Partial<typeof chatsJobs.$inferInsert> = {}) {
	const id = `j_${crypto.randomUUID().replaceAll("-", "")}`;
	await db.insert(chatsJobs).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		kind: "shell",
		...fields,
	});
	return id;
}

const jobRow = async (id: string) =>
	(
		await db
			.select({
				status: chatsJobs.status,
				exitCode: chatsJobs.exitCode,
				endedAt: chatsJobs.endedAt,
				stopReason: chatsJobs.stopReason,
			})
			.from(chatsJobs)
			.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)))
	)[0];

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Jobs Org", slug: `jobs-org-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `jobs-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "Jobs" });
	for (const id of [DEV, OTHER_DEV]) {
		const boxId = `box_${crypto.randomUUID()}`;
		await db.insert(chatsAgents).values({
			id,
			organizationId: ORG,
			kind: "custom",
			ownerUserId: OWNER,
			name: `Dev ${id.slice(0, 4)}`,
			color: "#F2B23E",
			boxId,
		});
		credentials.set(id, await signBoxCredential(keys, { agentId: id, boxId }));
	}
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

test("an event from another Dev's box is not found", async () => {
	const job = await runningJob();
	const response = await post(OTHER_DEV, job, exited(job, "done", 0));
	expect(response.status).toBe(404);
	expect((await jobRow(job))?.status).toBe("running");
});

test("process/exited ends the job once, and a repeat changes nothing", async () => {
	const job = await runningJob();
	expect((await post(DEV, job, exited(job, "killed", 137))).status).toBe(204);
	const ended = await jobRow(job);
	expect(ended).toEqual({
		status: "killed",
		exitCode: 137,
		endedAt: NOW,
		stopReason: null,
	});
	expect((await post(DEV, job, exited(job, "done", 0))).status).toBe(204);
	expect(await jobRow(job)).toEqual(ended);
});

test("process/matched resumes the job's hook and leaves it running", async () => {
	const job = await runningJob();
	const event = {
		event: "process/matched",
		params: { processId: job, sessionId: "s", lines: ["ERROR disk full"] },
	};
	expect((await post(DEV, job, event)).status).toBe(204);
	expect(resumed.at(-1)).toEqual({
		token: `chats-job:${DEV}:${job}`,
		event: event as JobEvent,
	});
	expect((await jobRow(job))?.status).toBe("running");
});

test("a command its box ended at its time limit records why", async () => {
	const job = await runningJob();
	await post(DEV, job, exited(job, "timed_out", null));
	expect(await jobRow(job)).toMatchObject({
		status: "exited",
		stopReason: "limit",
	});
});

const matched = (jobId: string, lines: string[]) => ({
	event: "process/matched",
	params: { processId: jobId, sessionId: "s", lines },
});

const lastNotice = async () =>
	(
		await db
			.select({ prompt: chatsTurns.prompt })
			.from(chatsTurns)
			.where(eq(chatsTurns.agentId, DEV))
			.orderBy(desc(chatsTurns.createdAt))
			.limit(1)
	)[0]?.prompt ?? "";

test("a monitor's lines are a notice turn each, and past 30 notices in an hour it is stopped instead", async () => {
	const job = await runningJob({ kind: "monitor", description: "deploys" });
	expect((await post(DEV, job, matched(job, ["deployed v42"]))).status).toBe(
		204,
	);
	const notice = await lastNotice();
	expect(notice).toContain(
		`<task-id>${job}</task-id>\n<task-type>monitor</task-type>\n<status>event</status>\n<summary>Monitor "deploys" saw 1 new line</summary>\n<result>deployed v42</result>`,
	);
	expect((await jobRow(job))?.status).toBe("running");

	await db
		.update(chatsJobs)
		.set({ notices: 30, noticesSince: new Date(NOW.getTime() - 60_000) })
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, job)));
	await post(DEV, job, matched(job, ["deployed v43"]));
	expect(await jobRow(job)).toMatchObject({
		status: "killed",
		stopReason: "flooded",
	});
	expect(await lastNotice()).toBe(notice);
});

test("a body that is not an exec/v1 event is refused", async () => {
	const job = await runningJob();
	expect(
		(await post(DEV, job, { event: "process/exited", params: {} })).status,
	).toBe(400);
	expect((await post(DEV, job, "not json")).status).toBe(400);
});
