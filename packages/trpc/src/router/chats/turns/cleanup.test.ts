import { beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import { chatsJobs, chatsSessions } from "@superset/db/schema";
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

let terminated: string[];
const running = [
	{ processId: "in_chat", sessionId: "s1" },
	{ processId: "elsewhere", sessionId: "s2" },
];
const execFetch = async (url: string, init: RequestInit) => {
	if (url.endsWith("/process/terminate")) {
		terminated.push(JSON.parse(String(init.body)).processId);
		return Response.json({ status: "killed" });
	}
	return Response.json({
		processes: running.map((process) => ({
			...process,
			status: "running",
			startedAt: new Date().toISOString(),
			endedAt: null,
			exitCode: null,
		})),
	});
};

let deletedLogs: string[];

beforeEach(() => {
	terminated = [];
	closed.length = 0;
	chatSessionRows = [];
	jobsInChat = [];
	reads.length = 0;
	deletedLogs = [];
});

async function depsWithBox(up: boolean) {
	const boxes = memoryBoxes();
	if (up) await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	const deps = {
		boxes,
		boxKeys: () => keys,
		execFetch,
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

	expect(terminated.sort()).toEqual(["elsewhere", "in_chat"]);
	expect(closed).toMatchObject([{ status: "killed" }]);
	expect(destroy).toHaveBeenCalledWith(AGENT);
});

test("deleting a chat terminates only that chat's jobs and closes their rows", async () => {
	const { deps } = await depsWithBox(true);

	await releaseChat(deps, GROUP, [AGENT], {
		devs: [],
		jobs: [{ agentId: AGENT, id: "in_chat" }],
		sessions: [],
	});

	expect(terminated).toEqual(["in_chat"]);
	expect(closed).toMatchObject([{ status: "killed" }]);
});

test("a stopped box is not started to terminate its jobs", async () => {
	const { deps, boxes } = await depsWithBox(false);
	const wake = spyOn(boxes, "wake");

	await destroyDevs(deps, [AGENT], []);

	expect(wake).not.toHaveBeenCalled();
	expect(terminated).toEqual([]);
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
	jobsInChat = [{ agentId: AGENT, id: "in_chat" }];

	await releaseChat(deps, GROUP, [AGENT]);

	expect(reads).toEqual(["jobs", "deleted sessions"]);
	expect(terminated).toEqual(["in_chat"]);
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
