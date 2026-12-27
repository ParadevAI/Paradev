import { expect, test } from "bun:test";
import { Outbox, promptSteer } from "./outbox";

test("a hold stops an in-progress flush before the next queued send", async () => {
	let canSend = true;
	let release = () => {};
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	const sent: string[] = [];
	const outbox = new Outbox({
		canSend: () => canSend,
		send: async (entry) => {
			sent.push(entry.clientId);
			if (sent.length === 1) await pending;
			outbox.confirm(entry.clientId);
		},
	});
	const first = outbox.enqueue([{ type: "text", text: "first" }]);
	const second = outbox.enqueue([{ type: "text", text: "second" }]);
	const flushing = outbox.flush();
	canSend = false;
	release();
	await flushing;
	expect(sent).toEqual([first.clientId]);
	expect(outbox.snapshot()).toMatchObject([
		{ clientId: second.clientId, state: "queued", attempts: 0 },
	]);
	canSend = true;
	await outbox.flush();
	expect(sent).toEqual([first.clientId, second.clientId]);
	expect(outbox.snapshot()).toEqual([]);
});

test("a flush does not send an entry discarded while another send was pending", async () => {
	let release = () => {};
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	const sent: string[] = [];
	const outbox = new Outbox({
		send: async (entry) => {
			sent.push(entry.clientId);
			await pending;
			outbox.confirm(entry.clientId);
		},
	});
	const first = outbox.enqueue([{ type: "text", text: "first" }]);
	const removed = outbox.enqueue([{ type: "text", text: "removed" }]);
	const flushing = outbox.flush();
	outbox.discard(removed.clientId);
	release();
	await flushing;
	expect(sent).toEqual([first.clientId]);
});

test("a prompt steers softly by default, hard on a pending approval, and not at all with no turn", () => {
	const base = { runningTurnId: "t1", hasPendingApproval: false };
	expect(promptSteer({ ...base, steer: true, softDefault: true })).toEqual({
		expectedTurnId: "t1",
		soft: true,
	});
	expect(promptSteer({ ...base, steer: false, softDefault: true })).toBe(
		undefined,
	);
	expect(
		promptSteer({
			runningTurnId: "t1",
			hasPendingApproval: true,
			steer: false,
			softDefault: true,
		}),
	).toEqual({ expectedTurnId: "t1" });
	expect(
		promptSteer({
			...base,
			runningTurnId: null,
			steer: true,
			softDefault: true,
		}),
	).toBe(undefined);
});

test("a prompt keeps the client id it was given", () => {
	const outbox = new Outbox({ send: async () => {} });
	const entry = outbox.enqueue(
		[{ type: "text", text: "held" }],
		undefined,
		"c1",
	);
	expect(entry.clientId).toBe("c1");
});

test("a client id already in the outbox is not reused", () => {
	const outbox = new Outbox({ send: async () => {} });
	outbox.enqueue([{ type: "text", text: "first" }], undefined, "c1");
	const second = outbox.enqueue(
		[{ type: "text", text: "second" }],
		undefined,
		"c1",
	);
	expect(second.clientId).not.toBe("c1");
});

function heldOutbox(inflightWaitMs?: number) {
	const sent: string[] = [];
	const settle: Record<string, () => void> = {};
	const outbox = new Outbox({
		inflightWaitMs,
		send: (entry) => {
			sent.push(entry.clientId);
			return new Promise<void>((resolve) => {
				settle[entry.clientId] = resolve;
			});
		},
	});
	const send = (clientId: string) => {
		outbox.enqueue([{ type: "text", text: clientId }], undefined, clientId);
		return outbox.flush();
	};
	return { outbox, sent, settle, send };
}

test("prompts sent while an earlier one is in flight go out once each, in order", async () => {
	const { sent, settle, send } = heldOutbox();
	const flushes = [send("a"), send("b"), send("c")];
	await Bun.sleep(0);
	expect(sent).toEqual(["a"]);
	settle.a?.();
	await Bun.sleep(0);
	expect(sent).toEqual(["a", "b"]);
	settle.b?.();
	await Bun.sleep(0);
	expect(sent).toEqual(["a", "b", "c"]);
	settle.c?.();
	await Promise.all(flushes);
	expect(sent).toEqual(["a", "b", "c"]);
});

test("a confirmed prompt whose request never settles does not hold the next one", async () => {
	const { outbox, sent, send } = heldOutbox();
	void send("a");
	void send("b");
	outbox.confirm("a");
	await Bun.sleep(0);
	expect(sent).toEqual(["a", "b"]);
});

test("a prompt that is neither confirmed nor settled holds the next one only for the wait limit", async () => {
	const { sent, send } = heldOutbox(5);
	void send("a");
	void send("b");
	await Bun.sleep(0);
	expect(sent).toEqual(["a"]);
	await Bun.sleep(20);
	expect(sent).toEqual(["a", "b"]);
});

test("a flush that waited does not send again a prompt that the other flush sent", async () => {
	const sent: string[] = [];
	let settleFirst = () => {};
	const outbox = new Outbox({
		send: (entry) => {
			sent.push(entry.clientId);
			if (entry.clientId !== "a") return Promise.resolve();
			return new Promise<void>((resolve) => {
				settleFirst = resolve;
			});
		},
	});
	outbox.enqueue([{ type: "text", text: "a" }], undefined, "a");
	outbox.enqueue([{ type: "text", text: "b" }], undefined, "b");
	const first = outbox.flush();
	settleFirst();
	await Promise.all([first, outbox.flush()]);
	expect(sent).toEqual(["a", "b"]);
});
