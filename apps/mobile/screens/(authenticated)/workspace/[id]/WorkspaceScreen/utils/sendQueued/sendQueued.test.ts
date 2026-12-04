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
			const index = queue.indexOf(item);
			if (index === -1) throw new Error(`not queued: ${item}`);
			queue.splice(index, 1);
		},
	};
}

test("sends in order and picks up items queued meanwhile", async () => {
	const { queue, attempted, next, sent } = queueOf(["a", "b"]);
	await sendQueued({
		key: "order",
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
		key: "failure",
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

test("a second run for the same key does not resend what is in flight", async () => {
	const { queue, attempted, next, sent } = queueOf(["a"]);
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const send = async (item: string) => {
		attempted.push(item);
		await held;
	};
	const first = sendQueued({ key: "overlap", next, sent, send });
	await sendQueued({ key: "overlap", next, sent, send });
	release();
	await first;
	expect(attempted).toEqual(["a"]);
	expect(queue).toEqual([]);
});

test("stops when the queue does not drop what was sent", async () => {
	const attempted: string[] = [];
	await sendQueued({
		key: "stuck",
		next: () => "a",
		sent: () => {},
		send: async (item) => {
			attempted.push(item);
		},
	});
	expect(attempted).toEqual(["a"]);
});
