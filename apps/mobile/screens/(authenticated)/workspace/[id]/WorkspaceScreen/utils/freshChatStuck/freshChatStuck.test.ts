import { expect, test } from "bun:test";
import { freshChatStuck } from "./freshChatStuck";

const waiting = {
	listFailed: false,
	unreachable: false,
	waking: false,
	wakeFailed: false,
};

test("a new chat the list has not shown is not stuck while the list is fine", () => {
	expect(freshChatStuck(waiting)).toBe(false);
});

test("a failed list makes it stuck", () => {
	expect(freshChatStuck({ ...waiting, listFailed: true })).toBe(true);
});

test("a list an asleep box fails while its wake runs does not", () => {
	expect(freshChatStuck({ ...waiting, listFailed: true, waking: true })).toBe(
		false,
	);
});

test("an unreachable box makes it stuck", () => {
	expect(freshChatStuck({ ...waiting, unreachable: true })).toBe(true);
});

test("a list that fails after the wake failed makes it stuck", () => {
	expect(
		freshChatStuck({
			...waiting,
			listFailed: true,
			waking: true,
			wakeFailed: true,
		}),
	).toBe(true);
});
