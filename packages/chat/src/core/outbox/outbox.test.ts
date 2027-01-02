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

test("an abandoned outbox hands back what the host has not taken, and a send in flight only if it fails", async () => {
	let fail = (_error: Error) => {};
	let flyingSent = () => {};
	const flyingStarted = new Promise<void>((resolve) => {
		flyingSent = resolve;
	});
	const outbox = new Outbox({
		send: (entry) => {
			if (
				entry.content[0]?.type === "text" &&
				entry.content[0].text === "taken"
			)
				return Promise.resolve();
			flyingSent();
			return new Promise<void>((_resolve, reject) => {
				fail = reject;
			});
		},
	});
	const taken = outbox.enqueue([{ type: "text", text: "taken" }]);
	await outbox.flush();
	const flying = outbox.enqueue([{ type: "text", text: "flying" }]);
	const flushing = outbox.flush();
	await flyingStarted;
	const waiting = outbox.enqueue([{ type: "text", text: "waiting" }]);
	const reported: string[][] = [];
	outbox.abandon((entries) =>
		reported.push(entries.map((entry) => entry.clientId)),
	);
	expect(reported).toEqual([[waiting.clientId]]);
	fail(new Error("chat session is not running"));
	await flushing;
	expect(reported).toEqual([[waiting.clientId], [flying.clientId]]);
	expect(outbox.snapshot().map((entry) => entry.clientId)).toEqual([
		taken.clientId,
	]);
});

test("a send in flight that the host takes after the outbox is abandoned is not handed back", async () => {
	let accept = () => {};
	const outbox = new Outbox({
		send: () =>
			new Promise<void>((resolve) => {
				accept = resolve;
			}),
	});
	const flying = outbox.enqueue([{ type: "text", text: "flying" }]);
	const flushing = outbox.flush();
	const reported: unknown[] = [];
	outbox.abandon((entries) => reported.push(entries));
	accept();
	await flushing;
	expect(reported).toEqual([]);
	expect(outbox.snapshot()).toMatchObject([
		{ clientId: flying.clientId, state: "queued", attempts: 1 },
	]);
});

test("an abandoned outbox hands back a failed entry", async () => {
	const outbox = new Outbox({
		send: () => Promise.reject(new Error("refused")),
	});
	const failed = outbox.enqueue([{ type: "text", text: "failed" }]);
	await outbox.flush();
	const reported: unknown[] = [];
	outbox.abandon((entries) => reported.push(...entries));
	expect(reported).toMatchObject([
		{ clientId: failed.clientId, state: "failed", lastError: "refused" },
	]);
	expect(outbox.snapshot()).toEqual([]);
});

test("a prompt keeps the command id of an earlier try", () => {
	const outbox = new Outbox({ send: async () => {} });
	const entry = outbox.enqueue(
		[{ type: "text", text: "again" }],
		undefined,
		undefined,
		"command-1",
	);
	expect(entry.commandId).toBe("command-1");
	expect(entry.clientId).not.toBe("command-1");
});

test("each prompt is held once and released once: when the host takes it, or when it leaves the outbox first", async () => {
	const log: string[] = [];
	const text = (value: string) => [{ type: "text" as const, text: value }];
	const name = (entry: { content: unknown }) =>
		(entry.content as { text: string }[])[0]?.text;
	let fail = false;
	const outbox = new Outbox({
		send: async () => {
			if (fail) throw new Error("offline");
		},
		onHeld: (entry) => log.push(`held ${name(entry)}`),
		onReleased: (entry) => log.push(`released ${name(entry)}`),
	});

	const taken = outbox.enqueue(text("taken"));
	await outbox.flush();
	await outbox.flush();
	outbox.confirm(taken.clientId);
	expect(log).toEqual(["held taken", "released taken"]);

	fail = true;
	const failed = outbox.enqueue(text("failed"));
	await outbox.flush();
	expect(log).toEqual(["held taken", "released taken", "held failed"]);
	outbox.discard(failed.clientId);

	outbox.enqueue(text("waiting"));
	outbox.abandon((entries) => log.push(`handed back ${name(entries[0])}`));
	expect(log.slice(3)).toEqual([
		"released failed",
		"held waiting",
		"handed back waiting",
		"released waiting",
	]);
});

test("a prompt the host has under another client id leaves the outbox without an echo", async () => {
	const released: string[] = [];
	const outbox = new Outbox({
		send: async () => ({ duplicate: true }),
		onReleased: (entry) => released.push(entry.commandId),
	});

	const entry = outbox.enqueue([{ type: "text", text: "again" }]);
	await outbox.flush();

	expect(outbox.snapshot()).toEqual([]);
	expect(released).toEqual([entry.commandId]);
});

test("a prompt queued while another is in flight waits for it, and each is sent once", async () => {
	const answers: (() => void)[] = [];
	const sent: string[] = [];
	let secondStarted = () => {};
	const secondSent = new Promise<void>((resolve) => {
		secondStarted = resolve;
	});
	const outbox = new Outbox({
		send: (entry) => {
			sent.push(entry.clientId);
			if (sent.length === 2) secondStarted();
			return new Promise<void>((resolve) => {
				answers.push(resolve);
			});
		},
	});
	const first = outbox.enqueue([{ type: "text", text: "first" }]);
	const flushing = outbox.flush();
	const second = outbox.enqueue([{ type: "text", text: "second" }]);
	const flushingAgain = outbox.flush();
	expect(sent).toEqual([first.clientId]);
	answers[0]?.();
	await secondSent;
	answers[1]?.();
	await Promise.all([flushing, flushingAgain]);
	expect(sent).toEqual([first.clientId, second.clientId]);
});

test("a failed prompt retried while another is in flight is sent after it", async () => {
	let answer = () => {};
	const sent: string[] = [];
	let retryStarted = () => {};
	const retrySent = new Promise<void>((resolve) => {
		retryStarted = resolve;
	});
	const outbox = new Outbox({
		maxAttempts: 1,
		send: (entry) => {
			sent.push(entry.clientId);
			if (sent.length === 1) return Promise.reject(new Error("refused"));
			if (sent.length === 3) retryStarted();
			return new Promise<void>((resolve) => {
				answer = resolve;
			});
		},
	});
	const failed = outbox.enqueue([{ type: "text", text: "failed" }]);
	await outbox.flush();
	const flying = outbox.enqueue([{ type: "text", text: "flying" }]);
	const flushing = outbox.flush();
	outbox.retry(failed.clientId);
	void outbox.flush();
	expect(sent).toEqual([failed.clientId, flying.clientId]);
	answer();
	await retrySent;
	answer();
	await flushing;
	expect(sent).toEqual([failed.clientId, flying.clientId, failed.clientId]);
});

test("a flush asked for from inside a send ends when that send ends", async () => {
	let answer = () => {};
	let inner: Promise<void> | undefined;
	let innerDone = false;
	const outbox = new Outbox({
		send: () => {
			inner = outbox.flush().then(() => {
				innerDone = true;
			});
			return new Promise<void>((resolve) => {
				answer = resolve;
			});
		},
	});
	outbox.enqueue([{ type: "text", text: "only" }]);
	const flushing = outbox.flush();
	await Promise.resolve();
	await Promise.resolve();
	expect(innerDone).toBe(false);
	answer();
	await flushing;
	await inner;
	expect(innerDone).toBe(true);
});
