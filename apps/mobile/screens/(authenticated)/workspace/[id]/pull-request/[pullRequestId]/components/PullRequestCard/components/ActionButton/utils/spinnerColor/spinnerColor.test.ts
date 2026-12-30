import { expect, test } from "bun:test";
import { spinnerColor } from "./spinnerColor";

test("the grey button's spinner takes the colour of its label", () => {
	expect(spinnerColor("plain", "hsl(0 0% 98%)")).toBe("hsl(0 0% 98%)");
});
