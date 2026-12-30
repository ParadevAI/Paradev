import { expect, test } from "bun:test";
import { createItemBodyRequester } from "./itemBodyRequester";

/** A requester whose reads the test answers and whose waits the test ends. */
function open({ maxPerRequest = 100 } = {}) {
	const reads: string[][] = [];
	let answer: (ids: readonly string[]) => Promise<readonly string[]> = async (
		ids,
	) => ids;
	let waiting: (() => void)[] = [];
	const requester = createItemBodyRequester({
		maxPerRequest,
		read: (ids) => {
			reads.push([...ids]);
			return answer(ids);
		},
		isFinal: (error) => (error as Error).message === "final",
		wait: (callback) => {
			waiting.push(callback);
			return () => {
				waiting = waiting.filter((other) => other !== callback);
			};
		},
	});
	const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
	return {
		requester,
		reads,
		settle,
		answerWith: (next: typeof answer) => {
			answer = next;
		},
		async endWaits() {
			const due = waiting;
			waiting = [];
			for (const callback of due) callback();
			await settle();
		},
	};
}

const refuse = (message: string) => async () => {
	throw new Error(message);
};

test("rows that ask together share a request, and no body is asked for twice at once", async () => {
	const { requester, reads, settle } = open({ maxPerRequest: 2 });
	requester.request(["a", "b"]);
	requester.request(["b", "c"]);
	await settle();
	expect(reads).toEqual([["a", "b"], ["c"]]);
});

test("a body is asked for again when its row lost it since", async () => {
	const { requester, reads, settle } = open();
	requester.request(["a"]);
	await settle();
	requester.request(["a"]);
	await settle();
	expect(reads).toEqual([["a"], ["a"]]);
});

test("a read that keeps failing says so, and a retry reads it again", async () => {
	const { requester, reads, settle, endWaits, answerWith } = open();
	answerWith(refuse("offline"));
	requester.request(["a"]);
	await settle();
	await endWaits();
	expect(requester.getStatus()).toBe("ok");
	await endWaits();
	expect(reads).toHaveLength(3);
	expect(requester.getStatus()).toBe("failed");

	answerWith(async (ids) => ids);
	requester.retry();
	await settle();
	expect(reads).toHaveLength(4);
	expect(requester.getStatus()).toBe("ok");
});

test("a body that cannot be read is reported missing and not asked for again", async () => {
	for (const answer of [refuse("final"), async () => []]) {
		const { requester, reads, settle, answerWith } = open();
		answerWith(answer);
		requester.request(["a"]);
		await settle();
		requester.request(["a"]);
		await settle();
		expect(reads).toEqual([["a"]]);
		expect(requester.getStatus()).toBe("missing");
	}
});

test("a reset drops the retries that wait", async () => {
	const { requester, reads, settle, endWaits, answerWith } = open();
	answerWith(refuse("offline"));
	requester.request(["a"]);
	await settle();
	requester.reset();
	await endWaits();
	expect(reads).toHaveLength(1);
});
