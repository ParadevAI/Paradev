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

test("a send left unanswered by a sender that went away gets one more attempt from the next, even at the limit", async () => {
	const outbox = new Outbox({ maxAttempts: 1 });
	const gone = outbox.attach({ send: () => new Promise(() => {}) });
	const entry = outbox.enqueue([{ type: "text", text: "hello" }]);
	void outbox.flush();
	expect(outbox.snapshot()).toMatchObject([{ state: "inflight", attempts: 1 }]);
	gone();
	expect(outbox.snapshot()).toMatchObject([{ state: "queued", attempts: 0 }]);
	const sent: string[] = [];
	outbox.attach({
		send: async (sending) => {
			sent.push(sending.clientId);
			outbox.confirm(sending.clientId);
		},
	});
	await outbox.flush();
	expect(sent).toEqual([entry.clientId]);
	expect(outbox.snapshot()).toEqual([]);
});

test("a send that fails at the limit stays failed for the user to retry or discard", async () => {
	const outbox = new Outbox({ maxAttempts: 1 });
	outbox.attach({ send: () => Promise.reject(new Error("refused")) });
	const entry = outbox.enqueue([{ type: "text", text: "hello" }]);
	await outbox.flush();
	outbox.attach({ send: () => Promise.reject(new Error("refused")) });
	await outbox.flush();
	expect(outbox.snapshot()).toMatchObject([
		{ clientId: entry.clientId, state: "failed", lastError: "refused" },
	]);
});

test("an earlier sender takes over and sends when the last one goes away", async () => {
	const outbox = new Outbox();
	const sent: string[] = [];
	outbox.attach({
		send: async (entry) => {
			sent.push(entry.clientId);
			outbox.confirm(entry.clientId);
		},
	});
	const top = outbox.attach({
		canSend: () => false,
		send: async () => {},
	});
	const entry = outbox.enqueue([{ type: "text", text: "hello" }]);
	await outbox.flush();
	expect(sent).toEqual([]);
	top();
	await Promise.resolve();
	expect(sent).toEqual([entry.clientId]);
});
