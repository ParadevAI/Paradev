import { beforeEach, expect, spyOn, test } from "bun:test";
import { memoryBoxes } from "../scripted";
import { withKeptStatus } from "./kept-status";

const DEV = "dev-1";
const WAKE = { boxId: "box_1", credential: "", env: {} };

let clock = 0;
beforeEach(() => {
	clock = 0;
});

function counted() {
	const provider = memoryBoxes();
	const status = spyOn(provider, "status");
	const boxes = withKeptStatus(provider, { keptMs: 3_000, now: () => clock });
	return { provider, boxes, calls: () => status.mock.calls.length };
}

test("callers in the same moment make one status call, and a box that is up is asked again after a few seconds", async () => {
	const { boxes, calls } = counted();
	await boxes.wake(DEV, WAKE);
	const found = await Promise.all([boxes.status(DEV), boxes.status(DEV)]);
	expect(found.map((box) => box?.id)).toEqual(["box_1", "box_1"]);
	clock = 2_999;
	await boxes.status(DEV);
	expect(calls()).toBe(1);
	clock = 3_000;
	await boxes.status(DEV);
	expect(calls()).toBe(2);
});

test("a box that is down is asked for each time, so a wait sees it come up", async () => {
	const { provider, boxes } = counted();
	expect(await boxes.status(DEV)).toBeNull();
	await provider.wake(DEV, WAKE);
	expect(await boxes.status(DEV)).toMatchObject({ id: "box_1" });
});

test("a stop, a failed call to the box and a fresh status do not use the kept one", async () => {
	const { provider, boxes } = counted();
	await boxes.wake(DEV, WAKE);
	await boxes.status(DEV);
	await boxes.stop(DEV);
	expect(await boxes.status(DEV)).toBeNull();

	await boxes.wake(DEV, WAKE);
	await boxes.status(DEV);
	await provider.stop(DEV);
	expect(await boxes.status(DEV)).not.toBeNull();
	await expect(boxes.commands(DEV).readFile("/agent/a", 100)).rejects.toThrow();
	expect(await boxes.status(DEV)).toBeNull();

	await boxes.wake(DEV, WAKE);
	await boxes.status(DEV);
	await provider.stop(DEV);
	expect(await boxes.status(DEV, { fresh: true })).toBeNull();
});

test("a status asked for before a stop is not kept after it", async () => {
	const { provider, boxes } = counted();
	await boxes.wake(DEV, WAKE);
	const answer = Promise.withResolvers<{ id: string; url: string }>();
	spyOn(provider, "status").mockReturnValueOnce(answer.promise);
	const early = boxes.status(DEV);
	await boxes.stop(DEV);
	answer.resolve({ id: "box_1", url: "" });
	await early;
	expect(await boxes.status(DEV)).toBeNull();
});
