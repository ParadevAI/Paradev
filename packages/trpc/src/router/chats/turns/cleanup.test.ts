import { beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import { destroyDevs, releaseChat } from "./cleanup";
import type { TurnDeps } from "./engine";
import { memoryBoxes } from "./scripted";

const AGENT = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const keys = generateBoxKeys();

const closed: unknown[] = [];
stub(db, {
	update: (table: unknown) => ({
		set: (fields: unknown) => ({
			where: async () => {
				if (table === chatsJobs) closed.push(fields);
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

beforeEach(() => {
	terminated = [];
	closed.length = 0;
});

async function depsWithBox(up: boolean) {
	const boxes = memoryBoxes();
	if (up) await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	const deps = {
		boxes,
		boxKeys: () => keys,
		execFetch,
	} as Partial<TurnDeps> as TurnDeps;
	return { deps, boxes };
}

test("deleting a Dev terminates its running jobs and closes their rows", async () => {
	const { deps, boxes } = await depsWithBox(true);
	const destroy = spyOn(boxes, "destroy");

	await destroyDevs(deps, [AGENT]);

	expect(terminated.sort()).toEqual(["elsewhere", "in_chat"]);
	expect(closed).toMatchObject([{ status: "killed" }]);
	expect(destroy).toHaveBeenCalledWith(AGENT);
});

test("deleting a chat terminates only that chat's jobs and closes their rows", async () => {
	const { deps } = await depsWithBox(true);

	await releaseChat(deps, GROUP, [AGENT], {
		devs: [],
		jobs: [{ agentId: AGENT, id: "in_chat" }],
	});

	expect(terminated).toEqual(["in_chat"]);
	expect(closed).toMatchObject([{ status: "killed" }]);
});

test("a stopped box is not started to terminate its jobs", async () => {
	const { deps, boxes } = await depsWithBox(false);
	const wake = spyOn(boxes, "wake");

	await destroyDevs(deps, [AGENT]);

	expect(wake).not.toHaveBeenCalled();
	expect(terminated).toEqual([]);
	expect(closed).toMatchObject([{ status: "killed" }]);
});
