import { describe, expect, test } from "bun:test";
import { displayStorage } from "./command";

const UPDATED = "2026-10-01T12:00:00.000Z";

describe("displayStorage", () => {
	test("lists each key with its record count", () => {
		const output = displayStorage({
			pageId: "page-1",
			keys: [{ key: "votes", scope: "slot", records: 3, updatedAt: UPDATED }],
		});
		expect(output).toContain("KEY");
		expect(output).toMatch(/votes\s+slot\s+3/);
	});

	test("prints a long key whole so it can be passed to --key", () => {
		const key = "k".repeat(128);
		const output = displayStorage({
			pageId: "page-1",
			keys: [{ key, scope: "slot", records: 1, updatedAt: UPDATED }],
		});
		expect(output).toContain(key);
	});

	test("escapes control characters a viewer stored", () => {
		const keys = displayStorage({
			pageId: "page-1",
			keys: [
				{
					key: "\u001b[2Jvotes",
					scope: "slot",
					records: 1,
					updatedAt: UPDATED,
				},
			],
		});
		const slots = displayStorage({
			pageId: "page-1",
			key: "votes",
			scope: "slot",
			records: [
				{
					userId: "u1",
					name: "Ada",
					image: null,
					value: "\u009b2J",
					updatedAt: UPDATED,
				},
			],
		});
		expect(keys).toContain("\\u001b[2Jvotes");
		expect(slots).toContain("\\u009b2J");
		expect(`${keys}${slots}`).not.toContain("\u001b");
		expect(`${keys}${slots}`).not.toContain("\u009b");
	});

	test("shows every person's slot for one key", () => {
		const output = displayStorage({
			pageId: "page-1",
			key: "votes",
			scope: "slot",
			records: [
				{
					userId: "u1",
					name: "Ada",
					image: null,
					value: { pick: "b" },
					updatedAt: UPDATED,
				},
			],
		});
		expect(output).toMatch(/Ada\s+\{"pick":"b"\}/);
	});

	test("says so when a key has no records", () => {
		expect(
			displayStorage({
				pageId: "page-1",
				key: "votes",
				scope: "slot",
				records: [],
			}),
		).toBe('No records for key "votes".');
	});
});

test("the key list shows each key's scope", () => {
	const output = displayStorage({
		pageId: "page-1",
		keys: [{ key: "status", scope: "shared", records: 1, updatedAt: UPDATED }],
	});
	expect(output).toContain("SCOPE");
	expect(output).toMatch(/status\s+shared\s+1/);
});
