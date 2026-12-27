import { expect, test } from "bun:test";
import { messageIdRange } from "./message-id-range";

test("an id's start names every id from its lowest to its highest", () => {
	expect(messageIdRange("1a2b3c4d")).toEqual([
		"1a2b3c4d000000000000000000000000",
		"1a2b3c4dffffffffffffffffffffffff",
	]);
	expect(messageIdRange("1a2b3c4d-5e6f-4")).toEqual([
		"1a2b3c4d5e6f40000000000000000000",
		"1a2b3c4d5e6f4fffffffffffffffffff",
	]);
});

test("a text longer than an id names none", () => {
	expect(messageIdRange("a".repeat(33))).toBeNull();
});
