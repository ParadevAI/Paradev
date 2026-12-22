import { expect, test } from "bun:test";
import { sinceTime } from "./sinceTime";

const NOW = new Date("2026-12-22T12:00:00.000Z");

test("reads minutes, hours, days and ISO times, and nothing else", () => {
	const at = (given: string) => sinceTime(given, NOW)?.toISOString();
	expect(at("30m")).toBe("2026-12-22T11:30:00.000Z");
	expect(at("12h")).toBe("2026-12-22T00:00:00.000Z");
	expect(at("7d")).toBe("2026-12-15T12:00:00.000Z");
	expect(at("2026-12-20T08:00:00Z")).toBe("2026-12-20T08:00:00.000Z");
	expect(at("2026-12-20")).toBe("2026-12-20T00:00:00.000Z");
	expect(at("yesterday")).toBeUndefined();
	expect(at("1w")).toBeUndefined();
});

test("a time further back than any event is the start of time", () => {
	expect(sinceTime("999999d", NOW)).toEqual(new Date(0));
});
