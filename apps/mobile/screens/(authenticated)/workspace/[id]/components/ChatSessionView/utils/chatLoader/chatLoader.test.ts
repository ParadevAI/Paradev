import { expect, test } from "bun:test";
import { chatLoader } from "./chatLoader";

test("the loader stays until the chat's rows are drawn and, after a wake, loaded unless already shown; a fresh chat has nothing to load", () => {
	const row = (
		rows: number,
		drawn: boolean,
		loading: boolean,
		afterWake: boolean,
		shown = false,
	) => chatLoader({ rows, drawn, shown, loading, afterWake });
	expect(row(0, true, true, false)).toEqual({
		hidden: false,
		empty: true,
		loading: true,
	});
	expect(row(3, false, false, false)).toEqual({
		hidden: true,
		empty: true,
		loading: true,
	});
	expect(row(3, true, true, true)).toEqual({
		hidden: true,
		empty: true,
		loading: true,
	});
	expect(row(3, true, true, true, true)).toEqual({
		hidden: false,
		empty: false,
		loading: true,
	});
	expect(row(3, true, true, false)).toEqual({
		hidden: false,
		empty: false,
		loading: true,
	});
	expect(
		chatLoader({
			rows: 0,
			drawn: true,
			shown: false,
			loading: true,
			afterWake: false,
			fresh: true,
		}),
	).toEqual({ hidden: false, empty: true, loading: false });
	expect(
		chatLoader({
			rows: 0,
			drawn: true,
			shown: true,
			loading: true,
			afterWake: false,
			fresh: true,
		}),
	).toEqual({ hidden: false, empty: true, loading: true });
	expect(row(3, true, false, true)).toEqual({
		hidden: false,
		empty: false,
		loading: false,
	});
});
