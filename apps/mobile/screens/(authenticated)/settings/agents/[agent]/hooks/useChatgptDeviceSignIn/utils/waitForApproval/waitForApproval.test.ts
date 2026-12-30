import { expect, test } from "bun:test";
import { waitForApproval } from "./waitForApproval";

const dropped = new Error("connection dropped");
const base = {
	isRetryable: (error: unknown) => error === dropped,
	intervalMs: 1,
	lifetimeMs: 1_000,
	signal: new AbortController().signal,
};

test("a dropped connection does not end the wait", async () => {
	const answers = [
		() => Promise.resolve({ status: "pending" as const }),
		() => Promise.reject(dropped),
		() => Promise.resolve({ status: "connected" as const }),
	];
	expect(
		await waitForApproval({
			...base,
			poll: () => answers.shift()?.() ?? Promise.reject(new Error("too many")),
		}),
	).toBe("connected");
});

test("a refusal ends the wait", async () => {
	const refused = new Error("refused");
	expect(
		waitForApproval({ ...base, poll: () => Promise.reject(refused) }),
	).rejects.toBe(refused);
});

test("a code nobody approves expires", async () => {
	expect(
		await waitForApproval({
			...base,
			lifetimeMs: 5,
			poll: () => Promise.resolve({ status: "pending" }),
		}),
	).toBe("expired");
});

test("closing the sheet stops the polling", async () => {
	const controller = new AbortController();
	let polls = 0;
	const wait = waitForApproval({
		...base,
		signal: controller.signal,
		poll: () => {
			polls += 1;
			controller.abort();
			return Promise.resolve({ status: "pending" });
		},
	});
	await wait.catch(() => {});
	expect(polls).toBe(1);
});
