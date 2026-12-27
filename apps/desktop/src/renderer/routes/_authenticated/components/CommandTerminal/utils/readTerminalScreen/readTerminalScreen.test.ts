import { describe, expect, test } from "bun:test";
import { readTerminalScreen } from "./readTerminalScreen";

function fakeTerminal(rows: Array<{ text: string; isWrapped: boolean }>) {
	return {
		buffer: {
			active: {
				length: rows.length,
				getLine: (i: number) => ({
					isWrapped: rows[i].isWrapped,
					translateToString: () => rows[i].text,
				}),
			},
		},
	} as never;
}

describe("readTerminalScreen", () => {
	test("joins soft-wrapped rows and keeps hard line breaks", () => {
		expect(
			readTerminalScreen(
				fakeTerminal([
					{ text: "Your token:", isWrapped: false },
					{ text: "sk-ant-oat01-abc", isWrapped: false },
					{ text: "def", isWrapped: true },
					{ text: "", isWrapped: false },
					{ text: "Store it.", isWrapped: false },
				]),
			),
		).toBe("Your token:\nsk-ant-oat01-abcdef\n\nStore it.");
	});
});
