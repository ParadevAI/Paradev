import { expect, test } from "bun:test";
import { boxAnswers } from "./boxAnswers";

const up = {
	host: true,
	terminalsReady: true,
	terminalsFailed: false,
	waking: false,
	wakeFailed: false,
};

test("a box that is up and listed answers", () => {
	expect(boxAnswers(up)).toBe(true);
});

test("a box with a wake in flight does not answer, even with its old terminals listed", () => {
	expect(boxAnswers({ ...up, waking: true })).toBe(false);
});

test("a box whose wake failed answers as it did before the wake", () => {
	expect(boxAnswers({ ...up, waking: true, wakeFailed: true })).toBe(true);
});

test("a box whose terminals did not load does not answer", () => {
	expect(boxAnswers({ ...up, terminalsFailed: true })).toBe(false);
	expect(boxAnswers({ ...up, terminalsReady: false })).toBe(false);
});
