import { expect, test } from "bun:test";
import { chatLoader } from "./chatLoader";

test("rows show once drawn, whatever is still loading; a fresh chat has nothing to load", () => {
	const row = (rows: number, drawn: boolean, loading: boolean) =>
		chatLoader({ rows, drawn, shown: false, loading });
	expect(row(0, true, true)).toEqual({
		hidden: false,
		empty: true,
		loading: true,
	});
	expect(row(3, false, false)).toEqual({
		hidden: true,
		empty: true,
		loading: true,
	});
	expect(row(3, true, true)).toEqual({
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
			fresh: true,
		}),
	).toEqual({ hidden: false, empty: true, loading: false });
	expect(
		chatLoader({
			rows: 0,
			drawn: true,
			shown: true,
			loading: true,
			fresh: true,
		}),
	).toEqual({ hidden: false, empty: true, loading: true });
});
