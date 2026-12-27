import { beforeEach, expect, spyOn, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { chatsAgents, chatsJobs, chatsTurns } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import type { BoxProvider } from "./boxes";
import { ensureBox, type TurnDeps } from "./engine";
import { memoryBoxes, memoryWakeLeases } from "./scripted";

const AGENT = crypto.randomUUID();
const NOW = new Date("2026-12-16T12:00:00Z");
const AGENT_ROW = {
	id: AGENT,
	name: "Ada",
	kind: "group",
	groupId: null,
	description: "",
};

let turns: { id: string }[] = [];
let jobs: { id: string }[] = [];

const rowsOf = (table: unknown) =>
	table === chatsAgents
		? [AGENT_ROW]
		: table === chatsTurns
			? turns
			: table === chatsJobs
				? jobs
				: [];

const filtered = (table: unknown) => ({
	where: () => ({
		for: async () => rowsOf(table),
		limit: async () => rowsOf(table),
	}),
});

const tx = {
	select: () => ({
		from: (table: unknown) => ({
			...filtered(table),
			innerJoin: () => filtered(table),
		}),
	}),
};

stub(dbWs, { transaction: (run: (t: typeof tx) => unknown) => run(tx) });
stub(db, {
	update: () => ({ set: () => ({ where: async () => {} }) }),
	select: () => ({
		from: (table: unknown) => ({
			where: async () => (table === chatsAgents ? [AGENT_ROW] : []),
		}),
	}),
});

beforeEach(() => {
	turns = [];
	jobs = [];
});

/** A box with ten minutes left of its session. */
async function expiringBox() {
	const memory = memoryBoxes();
	await memory.wake(AGENT, { boxId: "box_old", credential: "", env: {} });
	const boxes: BoxProvider = {
		...memory,
		status: async (agentId) => {
			const box = await memory.status(agentId);
			return box && box.id === "box_old"
				? { ...box, expiresAt: new Date(NOW.getTime() + 10 * 60_000) }
				: box;
		},
	};
	const stop = spyOn(boxes, "stop");
	const deps = {
		boxes,
		boxKeys: async () => generateBoxKeys(),
		boxApiUrl: "",
		fauxModel: true,
		now: () => NOW,
		wakeLeases: memoryWakeLeases(),
	} as Partial<TurnDeps> as TurnDeps;
	return { deps, stop };
}

test("a call that does not start a turn keeps an expiring box", async () => {
	const { deps, stop } = await expiringBox();
	const access = await ensureBox(deps, AGENT);
	expect(access.boxId).toBe("box_old");
	expect(stop).not.toHaveBeenCalled();
});

test("a turn's start replaces an expiring box that nothing else uses", async () => {
	const { deps, stop } = await expiringBox();
	const access = await ensureBox(deps, AGENT, { replaceExpiringFor: "turn_1" });
	expect(access.boxId).not.toBe("box_old");
	expect(stop).toHaveBeenCalledTimes(1);
});

test.each([
	["another turn", () => (turns = [{ id: "turn_2" }])],
	["a job", () => (jobs = [{ id: "job_1" }])],
])("a turn's start keeps an expiring box while %s runs on it", async (_name, busy) => {
	busy();
	const { deps, stop } = await expiringBox();
	const access = await ensureBox(deps, AGENT, { replaceExpiringFor: "turn_1" });
	expect(access.boxId).toBe("box_old");
	expect(stop).not.toHaveBeenCalled();
});
