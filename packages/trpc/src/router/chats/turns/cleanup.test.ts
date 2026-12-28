import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { rmSync } from "node:fs";
import { dirname } from "node:path";
import { db } from "@superset/db/client";
import { chatsJobs, chatsSessions } from "@superset/db/schema";
import {
	type BoxClient,
	createBoxClient,
} from "@superset/dev-runtime/boxClient";
import { type LocalBox, localBox } from "@superset/dev-runtime/localBox";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import { destroyDevs, endHelpersOf, releaseChat } from "./cleanup";
import type { TurnDeps } from "./engine";
import type { FunctionTurnDeps } from "./function-turn";
import { memoryBoxes } from "./scripted";

const AGENT = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const keys = generateBoxKeys();

const closed: unknown[] = [];
let chatSessionRows: { id: string }[];
let jobsInChat: { agentId: string; id: string }[];
const reads: string[] = [];
stub(db, {
	select: () => ({
		from: () => ({
			where: async () => {
				reads.push("jobs");
				return jobsInChat;
			},
		}),
	}),
	update: (table: unknown) => ({
		set: (fields: unknown) => ({
			where: async () => {
				if (table === chatsJobs) closed.push(fields);
			},
		}),
	}),
	delete: (table: unknown) => ({
		where: () => ({
			returning: async () => {
				reads.push("deleted sessions");
				return table === chatsSessions ? chatSessionRows : [];
			},
		}),
	}),
});

const S1 = crypto.randomUUID();
const S2 = crypto.randomUUID();
let box: LocalBox;
let client: BoxClient;
let ids: { inChat: string; elsewhere: string };

const terminated = async () =>
	(await client.list({ status: "all" }))
		.filter((job) => job.status === "killed")
		.map((job) => job.jobId);
const named = (jobIds: string[]) =>
	jobIds.map((id) => (id === ids.inChat ? "in_chat" : "elsewhere")).sort();

afterEach(async () => {
	for (const sessionId of [S1, S2]) {
		await client.stopSession({ sessionId, except: [] });
	}
	rmSync(dirname(box.dirs.agent), { recursive: true, force: true });
});

let deletedLogs: string[];

beforeEach(async () => {
	box = localBox();
	client = createBoxClient({ box: async () => box.commands });
	const start = async (sessionId: string) =>
		(
			await client.exec({
				callId: crypto.randomUUID(),
				sessionId,
				command: "sleep 30",
			})
		).jobId;
	ids = { inChat: await start(S1), elsewhere: await start(S2) };
	closed.length = 0;
	chatSessionRows = [];
	jobsInChat = [];
	reads.length = 0;
	deletedLogs = [];
});

async function depsWithBox(up: boolean) {
	const boxes = memoryBoxes({ commands: () => box.commands });
	if (up) await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	const deps = {
		boxes,
		boxKeys: () => keys,
		functionTurns: {
			deleteSessionLog: async (sessionId: string) => {
				deletedLogs.push(sessionId);
			},
		} as Partial<FunctionTurnDeps> as FunctionTurnDeps,
	} as Partial<TurnDeps> as TurnDeps;
	return { deps, boxes };
}

test("deleting a Dev terminates its running jobs and closes their rows", async () => {
	const { deps, boxes } = await depsWithBox(true);
	const destroy = spyOn(boxes, "destroy");

	await destroyDevs(deps, [AGENT], []);

	expect(named(await terminated())).toEqual(["elsewhere", "in_chat"]);
	expect(closed).toMatchObject([{ status: "killed" }]);
	expect(destroy).toHaveBeenCalledWith(AGENT);
});

test("deleting a chat terminates only that chat's jobs and closes their rows", async () => {
	const { deps } = await depsWithBox(true);

	await releaseChat(deps, GROUP, [AGENT], {
		devs: [],
		jobs: [{ agentId: AGENT, id: ids.inChat }],
		sessions: [],
	});

	expect(named(await terminated())).toEqual(["in_chat"]);
	expect(closed).toMatchObject([{ status: "killed" }]);
});

test("a stopped box is not started to terminate its jobs", async () => {
	const { deps, boxes } = await depsWithBox(false);
	const wake = spyOn(boxes, "wake");

	await destroyDevs(deps, [AGENT], []);

	expect(wake).not.toHaveBeenCalled();
	expect(await terminated()).toEqual([]);
	expect(closed).toMatchObject([{ status: "killed" }]);
});

test("deleting a Dev deletes the logs of its sessions", async () => {
	const { deps } = await depsWithBox(false);

	await destroyDevs(deps, [AGENT], ["s-dm", "s-group"]);

	expect(deletedLogs.sort()).toEqual(["s-dm", "s-group"]);
});

test("deleting a chat deletes the logs of its sessions", async () => {
	const { deps } = await depsWithBox(false);

	await releaseChat(deps, GROUP, [AGENT], {
		devs: [],
		jobs: [],
		sessions: ["s-other-dev", "s-this-dev"],
	});

	expect(deletedLogs.sort()).toEqual(["s-other-dev", "s-this-dev"]);
});

test("a Dev leaving a chat, with its member or alone, deletes its sessions there and their logs", async () => {
	const { deps } = await depsWithBox(false);
	chatSessionRows = [{ id: "s-left" }];

	await releaseChat(deps, GROUP, [AGENT]);

	expect(deletedLogs).toEqual(["s-left"]);
});

test("a Dev leaving a chat ends its running commands there, read before its sessions and their jobs go", async () => {
	const { deps } = await depsWithBox(true);
	jobsInChat = [{ agentId: AGENT, id: ids.inChat }];

	await releaseChat(deps, GROUP, [AGENT]);

	expect(reads).toEqual(["jobs", "deleted sessions"]);
	expect(named(await terminated())).toEqual(["in_chat"]);
});

test("a log the realtime service does not delete leaves the rest of the cleanup going", async () => {
	const { deps, boxes } = await depsWithBox(false);
	const destroy = spyOn(boxes, "destroy");
	deps.functionTurns = {
		deleteSessionLog: async () => {
			throw new Error("realtime is down");
		},
	} as Partial<FunctionTurnDeps> as FunctionTurnDeps;

	await destroyDevs(deps, [AGENT], ["s-dm"]);

	expect(destroy).toHaveBeenCalledWith(AGENT);
});

test("deleting a session alone deletes the helpers it started, with their sessions and logs", async () => {
	const { deps } = await depsWithBox(false);
	chatSessionRows = [{ id: "s-helper" }];

	await endHelpersOf(deps, ["s-parent"]);

	expect(reads).toContain("deleted sessions");
	expect(deletedLogs).toEqual(["s-helper"]);
});
