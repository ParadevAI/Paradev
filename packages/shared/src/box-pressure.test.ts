import { describe, expect, test } from "bun:test";
import {
	applyBoxPressureMessage,
	type BoxPressure,
	parseBoxPressure,
	parseBoxPressureMessage,
} from "./box-pressure";

const busy: BoxPressure = {
	level: "busy",
	limitedBy: ["cpu"],
	at: 1,
};

describe("parseBoxPressure", () => {
	test("accepts a report and drops duplicate resources", () => {
		expect(
			parseBoxPressure({ ...busy, limitedBy: ["cpu", "cpu", "memory"] }),
		).toEqual({ ...busy, limitedBy: ["cpu", "memory"] });
	});

	test("rejects an unknown level or an unknown resource", () => {
		expect(parseBoxPressure({ ...busy, level: "ok" })).toBeNull();
		expect(parseBoxPressure({ ...busy, limitedBy: ["disk"] })).toBeNull();
	});

	test("drops the process kill an older box still sends", () => {
		expect(
			parseBoxPressure({
				...busy,
				reap: { processName: "tsc", rssMb: 3100, at: 1 },
			}),
		).toEqual(busy);
	});
});

test("parseBoxPressureMessage keeps clears and drops malformed entries", () => {
	const message = parseBoxPressureMessage(
		JSON.stringify({
			type: "box-pressure",
			snapshot: false,
			workspaces: { a: busy, b: null, c: { level: "nope" } },
		}),
	);
	expect(message).toEqual({
		type: "box-pressure",
		snapshot: false,
		workspaces: { a: busy, b: null },
	});
	expect(parseBoxPressureMessage(JSON.stringify({ type: "nudge" }))).toBeNull();
});

describe("applyBoxPressureMessage", () => {
	const critical: BoxPressure = {
		level: "critical",
		limitedBy: ["memory"],
		at: 1,
	};
	const message = (
		snapshot: boolean,
		workspaces: Record<string, BoxPressure | null>,
	) => ({ type: "box-pressure" as const, snapshot, workspaces });

	test("a snapshot replaces the map and a change merges into it", () => {
		const first = applyBoxPressureMessage(
			{ workspaces: { old: busy }, dismissed: {} },
			message(true, { a: busy, b: busy }),
		);
		const second = applyBoxPressureMessage(
			first,
			message(false, { b: null, c: busy }),
		);
		expect(second.workspaces).toEqual({ a: busy, c: busy });
	});

	test("a dismissal survives a reconnect while the box is critical and ends with it", () => {
		const reconnected = applyBoxPressureMessage(
			{ workspaces: { a: critical }, dismissed: { a: true } },
			message(true, { a: { ...critical, at: 2 } }),
		);
		expect(reconnected.dismissed).toEqual({ a: true });
		expect(
			applyBoxPressureMessage(reconnected, message(false, { a: null }))
				.dismissed,
		).toEqual({});
	});
});
