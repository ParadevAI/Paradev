import { describe, expect, test } from "bun:test";
import { isStorageFull } from "./storage-full";

function coded(code: string, syscall?: string): Error {
	return Object.assign(new Error(code), { code, syscall });
}

describe("isStorageFull", () => {
	test("a full disk on a file write", () => {
		expect(isStorageFull(coded("ENOSPC", "write"))).toBe(true);
	});

	test("a full disk under SQLite", () => {
		expect(isStorageFull(coded("SQLITE_FULL"))).toBe(true);
	});

	test("not the inotify watch limit, which Linux also reports as ENOSPC", () => {
		expect(isStorageFull(coded("ENOSPC", "watch"))).toBe(false);
	});

	test("not other SQLite or errno failures", () => {
		for (const code of [
			"SQLITE_BUSY",
			"SQLITE_IOERR_WRITE",
			"SQLITE_CORRUPT",
			"EACCES",
			"EIO",
			"EDQUOT",
		]) {
			expect(isStorageFull(coded(code))).toBe(false);
		}
	});

	test("not a message that only mentions a full disk", () => {
		expect(isStorageFull(new Error("snapshot write failed: ENOSPC"))).toBe(
			false,
		);
		expect(isStorageFull(new Error("database or disk is full"))).toBe(false);
	});

	test("not a non-object", () => {
		expect(isStorageFull("ENOSPC")).toBe(false);
		expect(isStorageFull(null)).toBe(false);
	});
});
