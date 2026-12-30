import { expect, test } from "bun:test";
import { shareLoadOf } from "./shareLoadOf";

const query = (data: unknown, isError = false) => {
	const calls = { refetched: 0 };
	return {
		calls,
		data,
		isError,
		refetch: () => {
			calls.refetched += 1;
		},
	};
};

test("is ready only when every query has an answer", () => {
	expect(shareLoadOf([query([]), query(undefined)]).state).toBe("pending");
	expect(shareLoadOf([query([]), query([])]).state).toBe("ready");
});

test("a cached answer still counts after a failed refetch", () => {
	expect(shareLoadOf([query([], true)]).state).toBe("ready");
});

test("retry asks again only for what failed", () => {
	const answered = query([]);
	const failed = query(undefined, true);
	const load = shareLoadOf([answered, failed]);
	expect(load.state).toBe("failed");
	load.retry();
	expect([answered.calls.refetched, failed.calls.refetched]).toEqual([0, 1]);
});
