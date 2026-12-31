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

test("a prompt retried while another send is pending goes in the same flush", async () => {
	const sent: string[] = [];
	let release = () => {};
	const outbox = new Outbox({
		send: async (entry) => {
			sent.push(entry.clientId);
			if (sent.length === 1) throw new Error("refused");
			if (sent.length === 2)
				await new Promise<void>((resolve) => {
					release = resolve;
				});
			outbox.confirm(entry.clientId);
		},
	});
	outbox.enqueue([{ type: "text", text: "first" }], undefined, "c1");
	outbox.enqueue([{ type: "text", text: "second" }], undefined, "c2");
	const flushing = outbox.flush();
	await new Promise((resolve) => setImmediate(resolve));
	expect(sent).toEqual(["c1", "c2"]);
	outbox.retry("c1");
	void outbox.flush();
	release();
	await flushing;
	expect(sent).toEqual(["c1", "c2", "c1"]);
	expect(outbox.snapshot()).toEqual([]);
});

test.each([
	["fails", new TypeError("fetch failed")],
	["times out", new DOMException("no response", "TimeoutError")],
])("a prompt whose request %s releases the next one", async (_how, error) => {
	const sent: string[] = [];
	let endFirst = () => {};
	const outbox = new Outbox({
		send: ({ clientId }) => {
			sent.push(clientId);
			if (clientId !== "c1") return Promise.resolve();
			return new Promise<void>((_resolve, reject) => {
				endFirst = () => reject(error);
			});
		},
	});
	outbox.enqueue([{ type: "text", text: "first" }], undefined, "c1");
	const flushing = outbox.flush();
	outbox.enqueue([{ type: "text", text: "second" }], undefined, "c2");
	void outbox.flush();
	expect(sent).toEqual(["c1"]);
	endFirst();
	await flushing;
	expect(sent).toEqual(["c1", "c2"]);
	expect(outbox.snapshot()).toMatchObject([
		{ clientId: "c1", state: "failed", lastError: error.message },
		{ clientId: "c2", state: "queued" },
	]);
});
