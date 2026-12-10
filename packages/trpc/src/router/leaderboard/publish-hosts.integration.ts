import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	cloudWorkspaces,
	environments,
	handles,
	leaderboardDaily,
	members,
	organizations,
	publicProfiles,
	users,
} = await import("@superset/db/schema");
const { and, eq, inArray } = await import("drizzle-orm");
const { leaderboardRouter } = await import("./leaderboard");
const { cloudWorkspaceHostId } = await import("./schema");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const OTHER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const OWNER_BOX = crypto.randomUUID();
const OUTSIDER_BOX = crypto.randomUUID();
const LAPTOP = "a".repeat(32);
const suffix = Date.now();
const TODAY = new Date().toISOString().slice(0, 10);

const createCaller = createCallerFactory(
	createTRPCRouter({ leaderboard: leaderboardRouter }),
);

function callerFor(userId: string, box?: string) {
	return createCaller(
		createTRPCContext({
			session: {
				user: { id: userId, email: `lb-${userId}@example.com` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {} as never,
			headers: new Headers(),
			sandboxCaller: box
				? { workspaceId: box, organizationId: ORG, userId }
				: null,
		}),
	).leaderboard;
}

function day(output: number) {
	return {
		day: TODAY,
		provider: "anthropic",
		model: "claude-opus-5-5",
		uncachedInput: 0,
		cachedInput: 0,
		cacheWrite5m: 0,
		cacheWrite1h: 0,
		output,
		reasoningOutput: 0,
		usdEstimate: 0,
		approximate: false,
		sessions: 1,
	};
}

function publish(hostId: string, output: number) {
	return {
		payloadVersion: 2 as const,
		hostId,
		days: [day(output)],
		factoryDays: [],
	};
}

async function rowsFor(userId: string) {
	return await db
		.select({
			hostId: leaderboardDaily.hostId,
			output: leaderboardDaily.output,
		})
		.from(leaderboardDaily)
		.where(eq(leaderboardDaily.userId, userId));
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Leaderboard Org", slug: `lb-org-${suffix}` });
	await db.insert(users).values(
		[OWNER, OTHER, OUTSIDER].map((id, index) => ({
			id,
			name: `LB ${index}`,
			email: `lb-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		[OWNER, OTHER, OUTSIDER].map((userId) => ({
			organizationId: ORG,
			userId,
			role: "member",
		})),
	);
	const participants = [OWNER, OTHER].map((userId, index) => ({
		userId,
		handle: `lb-test-${index}-${suffix}`,
	}));
	await db
		.insert(handles)
		.values(
			participants.map((row) => ({ ...row, ownerType: "user" as const })),
		);
	await db.insert(publicProfiles).values(participants);
	const [environment] = await db
		.insert(environments)
		.values({
			organizationId: ORG,
			name: "Env",
			sourceKind: "image",
			sourceRef: "image",
			bundleSha: "sha",
		})
		.returning({ id: environments.id });
	await db.insert(cloudWorkspaces).values(
		[
			{ id: OWNER_BOX, userId: OWNER },
			{ id: OUTSIDER_BOX, userId: OUTSIDER },
		].map(({ id, userId }) => ({
			id,
			organizationId: ORG,
			name: "Cloud",
			branch: "b",
			baseBranch: "main",
			providerSandboxId: `lb-${id}`,
			status: "awake" as const,
			environmentId: environment?.id as string,
			createdByUserId: userId,
		})),
	);
});

afterAll(async () => {
	await db.delete(users).where(inArray(users.id, [OWNER, OTHER, OUTSIDER]));
	await db.delete(organizations).where(eq(organizations.id, ORG));
});

describe("leaderboard publish from a cloud workspace", () => {
	test("a box publishes its creator's usage under the workspace's host id", async () => {
		const result = await callerFor(OWNER, OWNER_BOX).publish(
			publish("anything-the-box-says", 100),
		);
		expect(result.written).toBe(1);
		expect(await rowsFor(OWNER)).toEqual([
			{ hostId: cloudWorkspaceHostId(OWNER_BOX), output: 100 },
		]);
	});

	test("a box cannot overwrite its creator's laptop rows", async () => {
		await callerFor(OWNER).publish(publish(LAPTOP, 500));
		await callerFor(OWNER, OWNER_BOX).publish(publish(LAPTOP, 1));

		const rows = await rowsFor(OWNER);
		expect(rows.find((row) => row.hostId === LAPTOP)?.output).toBe(500);
		expect(
			rows.find((row) => row.hostId === cloudWorkspaceHostId(OWNER_BOX))
				?.output,
		).toBe(1);
	});

	test("a box's usage never lands on another user", async () => {
		expect(await rowsFor(OTHER)).toEqual([]);
	});

	test("a box whose creator has not opted in writes nothing", async () => {
		await expect(
			callerFor(OUTSIDER, OUTSIDER_BOX).publish(publish("x", 10)),
		).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
		expect(await rowsFor(OUTSIDER)).toEqual([]);
	});

	test("a box can ask whether its creator takes part, and nothing else", async () => {
		expect(await callerFor(OWNER, OWNER_BOX).participating()).toMatchObject({
			participating: true,
			optedInAt: expect.any(Date),
		});
		expect(await callerFor(OUTSIDER, OUTSIDER_BOX).participating()).toEqual({
			participating: false,
			optedInAt: null,
		});
	});

	test("a box cannot join, leave, or read the profile on its creator's behalf", async () => {
		const box = callerFor(OWNER, OWNER_BOX);
		for (const call of [
			() => box.leave(),
			() => box.join({ handle: `lb-box-${suffix}` }),
			() => box.me({}),
			() => box.viewer(),
			() => box.updateProfile({ bio: "hi", xHandle: null, websiteUrl: null }),
		]) {
			await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
		}
	});

	test("cloud workspaces do not use up the machine budget", async () => {
		const owner = callerFor(OTHER);
		for (let host = 0; host < 10; host++) {
			await owner.publish(publish(`machine-${host}`, 1));
		}
		const otherBox = crypto.randomUUID();
		const [env] = await db
			.select({ id: cloudWorkspaces.environmentId })
			.from(cloudWorkspaces)
			.where(eq(cloudWorkspaces.id, OWNER_BOX));
		await db.insert(cloudWorkspaces).values({
			id: otherBox,
			organizationId: ORG,
			name: "Cloud",
			branch: "b",
			baseBranch: "main",
			providerSandboxId: `lb-${otherBox}`,
			status: "awake",
			environmentId: env?.id as string,
			createdByUserId: OTHER,
		});

		await expect(
			callerFor(OTHER, otherBox).publish(publish("x", 7)),
		).resolves.toMatchObject({ written: 1 });
		await expect(owner.publish(publish("machine-11", 1))).rejects.toMatchObject(
			{ code: "BAD_REQUEST" },
		);
	});

	test("a signed-in client cannot write under a cloud workspace host id", async () => {
		await expect(
			callerFor(OTHER).publish(
				publish(cloudWorkspaceHostId(crypto.randomUUID()), 1),
			),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			callerFor(OWNER).publish(publish(cloudWorkspaceHostId(OWNER_BOX), 9)),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		const rows = await db
			.select({ hostId: leaderboardDaily.hostId })
			.from(leaderboardDaily)
			.where(
				and(eq(leaderboardDaily.userId, OTHER), eq(leaderboardDaily.output, 1)),
			);
		expect(rows.length).toBe(10);
	});
});
