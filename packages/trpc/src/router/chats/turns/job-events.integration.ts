import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, chatsJobs, organizations, users } =
	await import("@superset/db/schema");
const { and, eq } = await import("drizzle-orm");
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

const post = (agentId: string, jobId: string, body: unknown) =>
	handleBoxRequest(
		{
			keys,
			turns: {} as never,
			now: () => new Date("2026-12-16T10:00:00Z"),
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

async function runningJob() {
	const id = `j_${crypto.randomUUID().replaceAll("-", "")}`;
	await db.insert(chatsJobs).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		kind: "shell",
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
		endedAt: new Date("2026-12-16T10:00:00Z"),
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

test("a body that is not an exec/v1 event is refused", async () => {
	const job = await runningJob();
	expect(
		(await post(DEV, job, { event: "process/exited", params: {} })).status,
	).toBe(400);
	expect((await post(DEV, job, "not json")).status).toBe(400);
});
