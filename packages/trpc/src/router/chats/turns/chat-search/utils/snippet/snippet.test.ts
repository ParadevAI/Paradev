import { expect, test } from "bun:test";
import { snippet } from "./snippet";

const long = `${"Talked about the weather for a long time. ".repeat(10)}Then we decided on Lisbon for the offsite.\n\n${"More words after that point. ".repeat(10)}`;

test("a long message is cut around the first match, with marks where it was cut", () => {
	const cut = snippet(long, ["lisbon"]);
	expect(cut).toContain("decided on Lisbon for the offsite.");
	expect(cut).toStartWith("…");
	expect(cut).toEndWith("…");
	expect(cut.length).toBeLessThanOrEqual(162);
	expect(cut).not.toContain("\n");
});

test("a short message is given whole, on one line", () => {
	expect(snippet("Lisbon\nin May", ["may"])).toBe("Lisbon in May");
});

test("with no match the message's start is given", () => {
	expect(snippet(long, ["tokyo"])).toStartWith("Talked about the weather");
});
