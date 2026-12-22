import { beforeEach, expect, spyOn, test } from "bun:test";
import { stub } from "../../../../../test/stub";
import { posthog } from "../../../../lib/analytics";
import { forgetChatsFlagAnswers, isChatsEnabled } from "./chatsProcedure";

const MINUTE = 60_000;
const person = { id: "u1", email: "U1@example.com" };

let answers: Promise<boolean | undefined>[] = [];
let asked = 0;
stub(posthog, {
	isFeatureEnabled: () => {
		asked++;
		return answers.shift();
	},
});
beforeEach(() => {
	forgetChatsFlagAnswers();
	answers = [];
	asked = 0;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("an answer over a minute old is returned at once while a new one is fetched", async () => {
	const later = Promise.withResolvers<boolean>();
	answers = [Promise.resolve(true), later.promise];
	expect(await isChatsEnabled(person, 0)).toBe(true);
	expect(await isChatsEnabled(person, MINUTE - 1)).toBe(true);
	expect(asked).toBe(1);

	expect(await isChatsEnabled(person, MINUTE)).toBe(true);
	expect(await isChatsEnabled(person, MINUTE + 1)).toBe(true);
	expect(asked).toBe(2);

	later.resolve(false);
	await settle();
	expect(await isChatsEnabled(person, MINUTE + 2)).toBe(false);
	expect(asked).toBe(2);
});

test("an answer ten minutes old is dropped: the call waits, and fails closed without a new one", async () => {
	const error = spyOn(console, "error").mockImplementation(() => {});
	answers = [
		Promise.resolve(true),
		Promise.reject(new Error("PostHog is down")),
		Promise.resolve(false),
	];
	await isChatsEnabled(person, 0);
	expect(await isChatsEnabled(person, 10 * MINUTE)).toBe(false);
	expect(await isChatsEnabled(person, 10 * MINUTE)).toBe(false);
	expect(asked).toBe(3);
	error.mockRestore();
});

test("a refresh that fails keeps the answer until it is dropped, and the next call asks again", async () => {
	answers = [
		Promise.resolve(true),
		Promise.resolve(undefined),
		Promise.resolve(true),
	];
	await isChatsEnabled(person, 0);
	await isChatsEnabled(person, MINUTE);
	await settle();
	expect(await isChatsEnabled(person, 2 * MINUTE)).toBe(true);
	expect(asked).toBe(3);
});

test("a person's first call waits for the answer, shared by calls made together", async () => {
	const first = Promise.withResolvers<boolean>();
	answers = [first.promise];
	const calls = [isChatsEnabled(person, 0), isChatsEnabled(person, 0)];
	first.resolve(true);
	expect(await Promise.all(calls)).toEqual([true, true]);
	expect(asked).toBe(1);
});
