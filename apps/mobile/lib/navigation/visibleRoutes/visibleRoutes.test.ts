import { describe, expect, test } from "bun:test";
import { type SeeThroughOptions, visibleRouteKeys } from "./visibleRoutes";

const HALF_SHEET = { presentation: "formSheet", sheetAllowedDetents: [0.5] };
const FULL_SHEET = { presentation: "formSheet", sheetAllowedDetents: [1.0] };

function visible(stack: [string, SeeThroughOptions][]) {
	const options = new Map(stack);
	return visibleRouteKeys(
		{ index: stack.length - 1, routes: stack.map(([key]) => ({ key })) },
		(key) => options.get(key),
	);
}

describe("visibleRouteKeys", () => {
	test("a screen under a half-height sheet or a transparent modal stays visible", () => {
		expect(
			visible([
				["home", {}],
				["voice", { presentation: "transparentModal" }],
				[
					"voice-chat",
					{ presentation: "formSheet", sheetAllowedDetents: [0.6, 1.0] },
				],
			]),
		).toEqual(["voice-chat", "voice", "home"]);
		expect(
			visible([
				["home", {}],
				["workspace", {}],
				["pull-requests", HALF_SHEET],
			]),
		).toEqual(["pull-requests", "workspace"]);
	});

	test("a pushed screen or a full-height sheet hides what is under it", () => {
		expect(
			visible([
				["home", {}],
				["workspace", {}],
			]),
		).toEqual(["workspace"]);
		expect(
			visible([
				["home", {}],
				["search", FULL_SHEET],
			]),
		).toEqual(["search"]);
		expect(
			visible([
				["home", {}],
				["search", { presentation: "formSheet" }],
			]),
		).toEqual(["search"]);
	});
});
