import { describe, expect, test } from "bun:test";
import { pageKeyAction } from "./pageKeyAction";

const press = (key: string, modifiers = {}) =>
	pageKeyAction({
		key,
		metaKey: false,
		ctrlKey: false,
		altKey: false,
		...modifiers,
	});

describe("pageKeyAction", () => {
	test("maps a number to the section with that number", () => {
		expect(press("0")).toEqual({ type: "window", id: "loop" });
		expect(press("8")).toEqual({ type: "window", id: "install" });
		expect(press("9")).toBeNull();
	});

	test("moves between commands", () => {
		expect(press("j")).toEqual({ type: "move", step: 1 });
		expect(press("k")).toEqual({ type: "move", step: -1 });
	});

	test("leaves browser shortcuts and other keys alone", () => {
		expect(press("k", { metaKey: true })).toBeNull();
		expect(press("y", { ctrlKey: true })).toBeNull();
		expect(press("Tab")).toBeNull();
	});
});
