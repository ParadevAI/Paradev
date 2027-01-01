import { describe, expect, test } from "bun:test";
import {
	personalRetention,
	readRetention,
} from "./useArchivedWorkspaceRetention";

describe("archived workspace retention against old and new hosts", () => {
	test("reads hours from a host that has them", () => {
		expect(readRetention({ days: 0, hours: 1 })).toEqual({
			hours: 1,
			supportsHours: true,
		});
		expect(readRetention({ days: 0, hours: 24 })).toEqual({
			hours: 24,
			supportsHours: true,
		});
	});

	test("converts days from an older host and offers it no hour options", () => {
		expect(readRetention({ days: 7 })).toEqual({
			hours: 168,
			supportsHours: false,
		});
		expect(readRetention(undefined)).toEqual({
			hours: null,
			supportsHours: false,
		});
	});

	test("hides a host-wide setting and data from an earlier session", () => {
		const legacy = { days: 3, hours: 72, userId: undefined };
		expect(personalRetention(legacy, "alice")).toBeUndefined();
		expect(personalRetention(legacy, undefined)).toBeUndefined();
		const mine = { ...legacy, userId: "alice" };
		expect(personalRetention(mine, "bob")).toBeUndefined();
		expect(personalRetention(mine, "alice")).toBe(mine);
	});
});
