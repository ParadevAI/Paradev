import { describe, expect, test } from "bun:test";
import {
	hasInFlightRowWrite,
	laneRectAfterTravel,
	planExternalSync,
	withExternalRows,
} from "./useSidebarDnd";

const dropped = new Set(["a", "b"]);

describe("hasInFlightRowWrite", () => {
	test("holds while a row the drop wrote has an unsettled host update", () => {
		expect(hasInFlightRowWrite({ a: { type: "update" } }, dropped)).toBe(true);
		expect(hasInFlightRowWrite({ b: { type: "update" } }, dropped)).toBe(true);
	});

	test("ignores updates for rows the drop did not touch", () => {
		expect(hasInFlightRowWrite({ zzz: { type: "update" } }, dropped)).toBe(
			false,
		);
	});

	test("does not hold on inserts or deletes", () => {
		expect(
			hasInFlightRowWrite(
				{ a: { type: "insert" }, b: { type: "delete" } },
				dropped,
			),
		).toBe(false);
	});

	test("is false with nothing in flight or nothing dropped", () => {
		expect(hasInFlightRowWrite({}, dropped)).toBe(false);
		expect(hasInFlightRowWrite({ a: { type: "update" } }, new Set())).toBe(
			false,
		);
	});
});

describe("planExternalSync", () => {
	test("holds while the drop's write is in flight, whatever the props say", () => {
		expect(
			planExternalSync({
				inFlight: true,
				wasHeld: false,
				fingerprint: "stale",
				prevFingerprint: "synced",
			}),
		).toBe("hold");
	});

	test("syncs on a data change when nothing was held", () => {
		expect(
			planExternalSync({
				inFlight: false,
				wasHeld: false,
				fingerprint: "b",
				prevFingerprint: "a",
			}),
		).toBe("sync");
	});

	test("skips when nothing changed and nothing was held", () => {
		expect(
			planExternalSync({
				inFlight: false,
				wasHeld: false,
				fingerprint: "a",
				prevFingerprint: "a",
			}),
		).toBe("skip");
	});

	test("rejected write: props roll back to the pre-drop shape, still reconciles", () => {
		// The hold kept the optimistic order on screen; the rolled-back props
		// fingerprint exactly what was last synced, so only the held flag can
		// force the model back to the truth.
		expect(
			planExternalSync({
				inFlight: false,
				wasHeld: true,
				fingerprint: "pre-drop",
				prevFingerprint: "pre-drop",
			}),
		).toBe("sync");
	});
});

describe("withExternalRows", () => {
	const model = (
		p1: string[],
		overrides: {
			pinned?: string[];
			p2?: string[];
			membership?: Record<string, string>;
		} = {},
	) => ({
		pinned: overrides.pinned ?? [],
		sessions: [],
		byProject: { p1, p2: overrides.p2 ?? [] },
		membership: overrides.membership ?? {},
	});
	const dragging = (...ids: string[]) => new Set(ids);

	test("adds new rows after their neighbour from the props", () => {
		const merged = withExternalRows(
			model(["ws::b", "ws::a"]),
			model(["ws::new-top", "ws::a", "ws::new-mid", "ws::b", "ws::new-end"]),
			dragging(),
		);
		expect(merged.byProject.p1).toEqual([
			"ws::new-top",
			"ws::b",
			"ws::new-end",
			"ws::a",
			"ws::new-mid",
		]);
	});

	test("puts a new first member below its dragged folder header", () => {
		const merged = withExternalRows(
			model(["sec::s", "ws::a", "sec::t"]),
			model(["sec::s", "ws::new", "ws::a", "sec::t"]),
			dragging("sec::s"),
		);
		expect(merged.byProject.p1).toEqual([
			"sec::s",
			"ws::new",
			"ws::a",
			"sec::t",
		]);
	});

	test("gives a row that was picked up but not moved the list of no drag", () => {
		const current = model(["sec::s", "ws::a", "ws::b"]);
		const external = model(["sec::s", "ws::a", "ws::b", "ws::c"]);
		expect(withExternalRows(current, external, dragging("ws::b"))).toEqual(
			withExternalRows(current, external, dragging()),
		);
	});

	test("removes a row the props no longer have", () => {
		const merged = withExternalRows(
			model(["ws::a", "ws::gone", "ws::b"]),
			model(["ws::a", "ws::b"]),
			dragging("ws::a"),
		);
		expect(merged.byProject.p1).toEqual(["ws::a", "ws::b"]);
	});

	test("leaves a row dragged into another container where the drag put it", () => {
		const merged = withExternalRows(
			model(["ws::b"], {
				pinned: ["ws::a"],
				membership: { "ws::b": "sec::s1" },
			}),
			model(["ws::a", "ws::b", "ws::c"], {
				membership: { "ws::a": "sec::s1", "ws::b": "sec::s1" },
			}),
			dragging("ws::a"),
		);
		expect(merged.pinned).toEqual(["ws::a"]);
		expect(merged.byProject.p1).toEqual(["ws::b", "ws::c"]);
		expect(merged.membership).toEqual({ "ws::b": "sec::s1" });
	});

	test("moves a row the props re-file to another container", () => {
		const merged = withExternalRows(
			model(["ws::a", "ws::b"]),
			model(["ws::a"], { p2: ["ws::b"] }),
			dragging("ws::a"),
		);
		expect(merged.byProject).toEqual({ p1: ["ws::a"], p2: ["ws::b"] });
	});
});

describe("laneRectAfterTravel", () => {
	const folded = {
		top: 132,
		bottom: 160,
		left: 0,
		right: 280,
		width: 280,
		height: 28,
	};

	test("a drop without travel stays on the lane, wherever the pointer is", () => {
		expect(laneRectAfterTravel(folded, 0)).toEqual(folded);
	});

	test("moves the lane's own rect by the distance dragged", () => {
		expect(laneRectAfterTravel(folded, -44)).toMatchObject({
			top: 88,
			bottom: 116,
			height: 28,
		});
	});
});
