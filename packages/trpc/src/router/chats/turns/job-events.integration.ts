import { afterAll, beforeAll, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsJobs,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, desc, eq } = await import("drizzle-orm");
const { localBox } = await import("@superset/dev-runtime/localBox");
const { memoryBoxes } = await import("./scripted");
const { handleBoxRequest } = await import("./box-api");
const { devBoxClient } = await import("./box-exec");
const { generateBoxKeys, signBoxCredential } = await import("./box-tokens");
const { checkJob, endJob } = await import("./job-watch");
const { jobToken } = await import("./job-token");

type TurnDeps = import("./engine").TurnDeps;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OTHER_DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const keys = await generateBoxKeys();
const credentials = new Map<string, string>();
const NOW = new Date("2026-12-16T10:00:00Z");
const box = localBox();
let sessionId = "";

const woken: string[] = [];
const wakes: (() => void)[] = [];
const wakesOf = (jobId: string) =>
	woken.filter((token) => token === jobToken(DEV, jobId)).length;
const wokenAgain = (jobId: string, count: number) =>
	new Promise<void>((resolve) => {
		const check = () =>
			wakesOf(jobId) >= count ? resolve() : wakes.push(check);
		check();
	});

const boxes = memoryBoxes({ commands: () => box.commands });
const turns = {
	boxes,
	boxApiUrl: "",
	flags: { isFeatureEnabled: async () => true },
	now: () => NOW,
	idleTimeoutMs: 60_000,
	turnRuns: {
		idleStop: async () => {},
		start: async () => ({
			outcome: async () => ({ cancelled: true as const }),
		}),
	} as Partial<TurnDeps["turnRuns"]> as TurnDeps["turnRuns"],
} as Partial<TurnDeps> as TurnDeps;
const apiDeps = {
	keys,
	turns,
	now: () => NOW,
	resumeJob: async (token: string) => {
		woken.push(token);
		for (const wake of wakes.splice(0)) wake();
	},
};

const post = (agentId: string, jobId: string, body: unknown) =>
	handleBoxRequest(
		apiDeps as never,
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

/** The API's routes for boxes as a box reaches them: its network adds the box's credential. */
const route = createServer((request, response) => {
	let body = "";
	request.on("data", (chunk) => {
		body += chunk;
	});
	request.on("end", async () => {
		const jobId = /^\/jobs\/([^/]+)\/events$/.exec(request.url ?? "")?.[1];
		const answer = jobId
			? await post(DEV, jobId, body)
			: new Response(null, { status: 404 });
		response.writeHead(answer.status).end();
	});
});

async function startJob(
	command: string,
	opts: {
		kind?: "shell" | "monitor";
		linePattern?: string;
		maxRuntimeMs?: number;
	} = {},
) {
	const client = devBoxClient(turns, DEV, async () => {});
	const { jobId } = await client.exec({
		callId: crypto.randomUUID(),
		sessionId,
		command,
		notify: {
			exit: true,
			...(opts.linePattern ? { linePattern: opts.linePattern } : {}),
		},
		...(opts.maxRuntimeMs ? { maxRuntimeMs: opts.maxRuntimeMs } : {}),
	});
	await db.insert(chatsJobs).values({
		id: jobId,
		agentId: DEV,
		groupId: GROUP,
		sessionId,
		kind: opts.kind ?? "shell",
		description: opts.kind === "monitor" ? "deploys" : "the build",
	});
	return { jobId, client };
}

const jobRow = async (id: string) =>
	(
		await db
			.select({
				status: chatsJobs.status,
				exitCode: chatsJobs.exitCode,
				stopReason: chatsJobs.stopReason,
			})
			.from(chatsJobs)
			.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)))
	)[0];

const lastNotice = async () =>
	(
		await db
			.select({ prompt: chatsTurns.prompt })
			.from(chatsTurns)
			.where(eq(chatsTurns.agentId, DEV))
			.orderBy(desc(chatsTurns.createdAt))
			.limit(1)
	)[0]?.prompt ?? "";

beforeAll(async () => {
	await new Promise<void>((resolve) => route.listen(0, "127.0.0.1", resolve));
	const address = route.address();
	turns.boxApiUrl =
		typeof address === "object" && address
			? `http://127.0.0.1:${address.port}`
			: "";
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
	await boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
	const [session] = await db
		.insert(chatsSessions)
		.values({ agentId: DEV, groupId: GROUP, kind: "chat" })
		.returning({ id: chatsSessions.id });
	sessionId = session?.id ?? "";
});

afterAll(async () => {
	await devBoxClient(turns, DEV, async () => {}).stopSession({
		sessionId,
		except: [],
	});
	route.close();
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("an event from another Dev's box is not found", async () => {
	const { jobId, client } = await startJob("sleep 30");
	const response = await post(OTHER_DEV, jobId, { event: "exited" });
	expect(response.status).toBe(404);
	expect((await jobRow(jobId))?.status).toBe("running");
	await client.kill({ sessionId, jobId });
});

test("a forged event the box does not bear out wakes nothing and changes nothing", async () => {
	const { jobId, client } = await startJob("sleep 30");
	for (const event of ["exited", "matched"]) {
		expect((await post(DEV, jobId, { event })).status).toBe(204);
	}
	expect(wakesOf(jobId)).toBe(0);
	expect(await jobRow(jobId)).toEqual({
		status: "running",
		exitCode: null,
		stopReason: null,
	});
	await client.kill({ sessionId, jobId });
});

test("a background exit reaches the API from the box and wakes the job's watch, which records it once", async () => {
	const { jobId } = await startJob("exit 3");
	await wokenAgain(jobId, 1);

	expect(await checkJob(turns, DEV, jobId)).toBe("ended");
	expect(await jobRow(jobId)).toEqual({
		status: "failed",
		exitCode: 3,
		stopReason: null,
	});
	expect((await post(DEV, jobId, { event: "exited" })).status).toBe(204);
	expect(wakesOf(jobId)).toBe(1);
});

test("a background command that a signal ended, out of memory for example, brings its notice", async () => {
	const { jobId } = await startJob("echo building; kill -9 $$");
	await wokenAgain(jobId, 1);
	expect(await checkJob(turns, DEV, jobId)).toBe("ended");
	await endJob(turns, DEV, jobId);
	const notice = await lastNotice();
	expect(notice).toContain(`<task-id>${jobId}</task-id>`);
	expect(notice).toContain(
		'<summary>Command "the build" exited with code 137</summary>',
	);
});

test("a command past its time limit is stored as timed out", async () => {
	const { jobId } = await startJob("sleep 30", { maxRuntimeMs: 200 });
	await wokenAgain(jobId, 1);
	expect(await checkJob(turns, DEV, jobId)).toBe("ended");
	expect((await jobRow(jobId))?.status).toBe("timed_out");
});

test("a monitor's matched line reaches the API and wakes its watch, which sends a notice; past 30 notices in an hour it is stopped instead", async () => {
	const { jobId, client } = await startJob(
		"echo deployed v42; until [ -f go ]; do sleep 0.02; done; echo deployed v43; sleep 30",
		{ kind: "monitor", linePattern: "^deployed" },
	);
	await wokenAgain(jobId, 1);
	expect(await checkJob(turns, DEV, jobId)).toBe("running");
	const notice = await lastNotice();
	expect(notice).toContain(
		`<task-id>${jobId}</task-id>\n<task-type>monitor</task-type>\n<status>event</status>\n<summary>Monitor "deploys" saw 1 new line</summary>\n<output-file>/tmp/dev-jobs/sessions/${sessionId}/${jobId}.log</output-file>\n<result>deployed v42</result>`,
	);

	await db
		.update(chatsJobs)
		.set({ notices: 30, noticesSince: new Date(NOW.getTime() - 60_000) })
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, jobId)));
	writeFileSync(join(box.dirs.agent, "go"), "");
	await wokenAgain(jobId, 2);
	expect(await checkJob(turns, DEV, jobId)).toBe("ended");
	expect(await jobRow(jobId)).toMatchObject({
		status: "killed",
		stopReason: "flooded",
	});
	expect(await lastNotice()).toBe(notice);
	expect((await client.jobStatus({ sessionId, jobId }))?.status).not.toBe(
		"running",
	);
});

test("a body that is not a job event is refused", async () => {
	const { jobId, client } = await startJob("sleep 30");
	expect((await post(DEV, jobId, { event: "process/exited" })).status).toBe(
		400,
	);
	expect((await post(DEV, jobId, "not json")).status).toBe(400);
	await client.kill({ sessionId, jobId });
});
