import { expect, test } from "bun:test";
import { sendQueued } from "./sendQueued";

function queueOf(items: string[]) {
	const queue = [...items];
	const attempted: string[] = [];
	return {
		queue,
		attempted,
		next: () => queue[0],
		sent: (item: string) => {
			queue.splice(queue.indexOf(item), 1);
		},
	};
}

test("sends in order and picks up items queued meanwhile", async () => {
	const { queue, attempted, next, sent } = queueOf(["a", "b"]);
	await sendQueued({
		next,
		sent,
		send: async (item) => {
			attempted.push(item);
			if (item === "a") queue.push("c");
		},
	});
	expect(attempted).toEqual(["a", "b", "c"]);
	expect(queue).toEqual([]);
});

test("a failed send keeps it and everything after it queued", async () => {
	const { queue, attempted, next, sent } = queueOf(["a", "b", "c"]);
	const run = sendQueued({
		next,
		sent,
		send: async (item) => {
			attempted.push(item);
			if (item === "b") throw new Error("host offline");
		},
	});
	await expect(run).rejects.toThrow("host offline");
	expect(attempted).toEqual(["a", "b"]);
	expect(queue).toEqual(["b", "c"]);
});

test("stops when the queue does not drop what was sent", async () => {
	const attempted: string[] = [];
	await sendQueued({
		next: () => "a",
		sent: () => {},
		send: async (item) => {
			attempted.push(item);
		},
	});
	expect(attempted).toEqual(["a"]);
});
