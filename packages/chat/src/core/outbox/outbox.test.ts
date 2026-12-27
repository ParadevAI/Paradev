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

test("overlapping flushes serialize sends in FIFO order", async () => {
	const releases = new Map<string, () => void>();
	const started: string[] = [];
	const outbox = new Outbox({
		send: async (entry) => {
			started.push(entry.clientId);
			await new Promise<void>((resolve) => {
				releases.set(entry.clientId, resolve);
			});
			outbox.confirm(entry.clientId);
		},
	});

	const first = outbox.enqueue(
		[{ type: "text", text: "first" }],
		undefined,
		"p1",
	);
	const flush1 = outbox.flush();
	expect(started).toEqual([first.clientId]);

	const second = outbox.enqueue(
		[{ type: "text", text: "second" }],
		undefined,
		"p2",
	);
	const flush2 = outbox.flush();

	// p2 must not be dispatched while p1 is still in flight
	expect(started).toEqual([first.clientId]);

	releases.get(first.clientId)?.();
	await Promise.resolve();
	await Promise.resolve();
	expect(started).toEqual([first.clientId, second.clientId]);

	releases.get(second.clientId)?.();
	await Promise.all([flush1, flush2]);
	expect(outbox.snapshot()).toEqual([]);
});
