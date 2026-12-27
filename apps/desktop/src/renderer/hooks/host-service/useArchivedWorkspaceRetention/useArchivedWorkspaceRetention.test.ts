import { describe, expect, test } from "bun:test";
import {
	readRetention,
	retentionSetInput,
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

	test("saves hours to a new host and days to an older one", () => {
		expect(retentionSetInput(1, true)).toEqual({ hours: 1 });
		expect(retentionSetInput(72, true)).toEqual({ hours: 72 });
		expect(retentionSetInput(72, false)).toEqual({ days: 3 });
		expect(retentionSetInput(0, false)).toEqual({ days: 0 });
	});
});
