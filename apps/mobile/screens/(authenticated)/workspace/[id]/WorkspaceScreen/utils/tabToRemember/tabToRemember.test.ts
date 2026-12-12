import { expect, test } from "bun:test";
import { tabToRemember } from "./tabToRemember";

const started = {
	terminalId: "s1",
	starting: false,
	fresh: true,
	kind: null,
};

test("a new chat is kept as a chat once it has started, before the box lists it", () => {
	expect(tabToRemember(started)).toEqual({ terminalId: "s1", kind: "chat" });
});

test("a launch id whose chat has not started is not kept", () => {
	expect(tabToRemember({ ...started, starting: true })).toBeNull();
});

test("a listed session is kept with its own kind", () => {
	expect(tabToRemember({ ...started, fresh: false, kind: "terminal" })).toEqual(
		{ terminalId: "s1", kind: "terminal" },
	);
});
