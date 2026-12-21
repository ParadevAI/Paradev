import { beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import { chatsAgents } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import type { Box, BoxProvider } from "./boxes";
import { ensureBox, type TurnDeps } from "./engine";
import { memoryBoxes, memoryWakeLeases } from "./scripted";
import type { WakeLeases } from "./wake-lease";

const AGENT = crypto.randomUUID();

const recorded: unknown[] = [];

stub(db, {
	update: () => ({
		set: (values: unknown) => ({
			where: async () => {
				recorded.push(values);
			},
		}),
	}),
	select: () => ({
		from: (table: unknown) => ({
			where: async () =>
				table === chatsAgents
					? [
							{
								id: AGENT,
								name: "Ada",
								kind: "group",
								groupId: null,
								description: "",
							},
						]
					: [],
		}),
	}),
});

beforeEach(() => {
	recorded.length = 0;
});

const keys = await generateBoxKeys();

/** One server: its own in-process state, and the leases and box host all servers share. */
const server = (boxes: BoxProvider, wakeLeases: WakeLeases) =>
	({
		boxes: { ...boxes },
		wakeLeases,
		wakePollMs: 0,
		boxKeys: async () => keys,
		boxApiUrl: "",
		fauxModel: true,
	}) as Partial<TurnDeps> as TurnDeps;

/** Leases that tell when a server was refused one. */
function watchedLeases(leases: WakeLeases) {
	const refused = Promise.withResolvers<void>();
	const watched: WakeLeases = {
		async take(agentId, ms) {
			const until = await leases.take(agentId, ms);
			if (!until) refused.resolve();
			return until;
		},
		release: (agentId, until) => leases.release(agentId, until),
	};
	return { leases: watched, refused: refused.promise };
}

/**
 * Where boxes run, as every server sees it: each wake makes a new box and
 * removes the one before, and a box answers only once its wake ends.
 */
function boxHost(opts: { wakeWaitsFor?: Promise<void> } = {}) {
	const state = {
		box: null as Box | null,
		answering: false,
		made: [] as string[],
		removed: [] as string[],
	};
	const host: BoxProvider = {
		...memoryBoxes(),
		async wake(_agentId, { boxId }) {
			if (state.box) state.removed.push(state.box.id);
			state.made.push(boxId);
			state.box = { id: boxId, url: "" };
			state.answering = false;
			await opts.wakeWaitsFor;
			state.answering = true;
			return state.box;
		},
		async status() {
			return state.answering ? state.box : null;
		},
		async stop() {
			if (state.box) state.removed.push(state.box.id);
			state.box = null;
		},
	};
	return { host, state };
}

test("two callers in one process that find the box stopped start one box, take one lease, and record the box as the Dev's", async () => {
	const boxes = memoryBoxes();
	const leases = memoryWakeLeases();
	const wake = spyOn(boxes, "wake");
	const take = spyOn(leases, "take");
	let started = 0;
	const deps = server(boxes, leases);
	const onStart = async () => {
		started++;
	};

	const [first, second] = await Promise.all([
		ensureBox(deps, AGENT, { onStart }),
		ensureBox(deps, AGENT, { onStart }),
	]);

	expect(wake).toHaveBeenCalledTimes(1);
	expect(take).toHaveBeenCalledTimes(1);
	expect(started).toBe(1);
	expect(second.boxId).toBe(first.boxId);
	expect(recorded).toEqual([{ boxId: first.boxId }]);
});

test("two servers that wake the same Dev at once start one box: the one without the lease gets the other's box", async () => {
	const shared = memoryWakeLeases(() => 0);
	const { leases, refused } = watchedLeases(shared);
	const { host, state } = boxHost({ wakeWaitsFor: refused });

	const [first, second] = await Promise.all([
		ensureBox(server(host, leases), AGENT),
		ensureBox(server(host, leases), AGENT),
	]);

	expect(state.made).toEqual([first.boxId]);
	expect(second.boxId).toBe(first.boxId);
	expect(await shared.take(AGENT, 1)).not.toBeNull();
});

test("a lease past its time, whose server died, is taken by the next server", async () => {
	let clock = 0;
	const shared = memoryWakeLeases(() => clock);
	await shared.take(AGENT, 1_000);
	const { leases, refused } = watchedLeases(shared);
	const { host, state } = boxHost();

	const waking = ensureBox(server(host, leases), AGENT);
	await refused;
	expect(state.made).toEqual([]);
	clock = 1_001;

	expect((await waking).boxId).toBe(state.made[0] as string);
	expect(state.made).toHaveLength(1);
});

test("a server without the lease does not remove a box that does not answer: it waits for that box", async () => {
	const shared = memoryWakeLeases(() => 0);
	await shared.take(AGENT, 1_000);
	const { leases, refused } = watchedLeases(shared);
	const { host, state } = boxHost();
	state.box = { id: "box_waking", url: "" };

	const waiting = ensureBox(server(host, leases), AGENT);
	await refused;
	state.answering = true;

	expect((await waiting).boxId).toBe("box_waking");
	expect(state.made).toEqual([]);
	expect(state.removed).toEqual([]);
});

test("a failed wake gives up its lease, so the next server need not wait for its time", async () => {
	const leases = memoryWakeLeases(() => 0);
	const { host } = boxHost();
	host.wake = async () => {
		throw new Error("no capacity");
	};

	await expect(ensureBox(server(host, leases), AGENT)).rejects.toThrow(
		"no capacity",
	);
	expect(await leases.take(AGENT, 1_000)).not.toBeNull();
});
