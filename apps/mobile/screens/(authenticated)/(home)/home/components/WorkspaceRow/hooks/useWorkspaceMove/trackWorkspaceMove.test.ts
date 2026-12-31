import { expect, test } from "bun:test";
import { trackWorkspaceMove } from "./trackWorkspaceMove";

const base = {
	workspaceId: "source",
	moveId: "move",
	stillActive: () => true,
	pollMs: 1,
};
const ready = {
	id: "move",
	fromWorkspaceId: "source",
	createdAt: new Date(),
	status: "ready",
};

test("a move reports once even when its source row disappears and the next request hangs", async () => {
	const end = Promise.withResolvers<typeof ready | null>();
	let started = false;
	let aborted = false;
	trackWorkspaceMove({
		...base,
		timeoutMs: 30,
		onEnd: end.resolve,
		latest: (signal) => {
			started = true;
			signal.addEventListener("abort", () => {
				aborted = true;
			});
			return new Promise<typeof ready | null>(() => {});
		},
	});
	expect(await end.promise).toBeNull();
	expect(started).toBe(true);
	expect(aborted).toBe(true);
});
test("only the current move reports after the source row remounts", async () => {
	const end = Promise.withResolvers<typeof ready | null>();
	const events: string[] = [];
	const first = Promise.withResolvers<void>();
	trackWorkspaceMove({
		...base,
		onEnd: () => events.push("old"),
		latest: async () => {
			first.resolve();
			return ready;
		},
	});
	await first.promise;
	trackWorkspaceMove({
		...base,
		moveId: "next",
		latest: async () => ({ ...ready, id: "next" }),
		onEnd: end.resolve,
	});
	expect((await end.promise)?.id).toBe("next");
	expect(events).toEqual([]);
});
