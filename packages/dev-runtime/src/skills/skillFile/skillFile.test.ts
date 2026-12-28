import { expect, test } from "bun:test";
import { skillFrontMatter } from "./skillFile.ts";

test("an empty field does not take the next line's field as its value", () => {
	expect(
		skillFrontMatter("triage", "---\nname:\ndescription: Useful\n---\n"),
	).toEqual({ name: "triage", description: "Useful" });
	expect(
		skillFrontMatter("triage", "---\r\nname: ci\r\ndescription:\r\n---\r\n"),
	).toEqual({ name: "ci", description: "" });
});
