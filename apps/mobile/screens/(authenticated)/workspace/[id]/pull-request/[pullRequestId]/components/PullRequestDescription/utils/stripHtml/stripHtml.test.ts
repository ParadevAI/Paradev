import { describe, expect, test } from "bun:test";
import { stripHtml } from "./stripHtml";

describe("stripHtml", () => {
	test("block tags keep the words on each side apart", () => {
		expect(
			stripHtml(
				"<details><summary>Screenshots</summary>Taken on an iPhone.</details>",
			),
		).toBe("Screenshots Taken on an iPhone.");
		expect(stripHtml("<p>One</p><p>Two</p>")).toMatch(/^One\s+Two$/);
		expect(stripHtml("<pre>one</pre><pre>two</pre>")).toMatch(/^one\s+two$/);
		expect(stripHtml("<SECTION>one</SECTION><SECTION>two</SECTION>")).toMatch(
			/^one\s+two$/,
		);
	});

	test("block tags leave markdown structure alone", () => {
		expect(stripHtml("- <p>First</p>\n1. <section>Second</section>")).toBe(
			"- First\n1. Second",
		);
		expect(stripHtml("> <p>Quoted</p>")).toBe("> Quoted");
		expect(stripHtml("- item\n  <p>Continued</p>")).toBe("- item\n  Continued");
		expect(stripHtml("`x` - <p>text</p>")).toBe("`x` - text");
		expect(stripHtml("**<p>Bold</p>**")).toBe("**Bold**");
		expect(stripHtml("<!-- a long template note -->Fix</p>\n- item")).toBe(
			"Fix\n- item",
		);
	});

	test("block tags look past bold marks for the next word", () => {
		expect(stripHtml("One</p><p>**Two**")).toBe("One **Two**");
	});

	test("block tags look past italic marks for the next word", () => {
		expect(stripHtml("<p>See</p><p>_note_</p>")).toBe("See _note_");
	});

	test("block tags look past closing emphasis on the left", () => {
		expect(stripHtml("**One**</p><p>Two")).toBe("**One** Two");
	});

	test("block tags inside an emphasis pair add no space", () => {
		expect(stripHtml("One**<p>Two</p>**")).toBe("One**Two**");
		expect(stripHtml("**<p>Bold</p>**`x`")).toBe("**Bold**`x`");
	});

	test("block tags add no space before closing punctuation", () => {
		expect(stripHtml("<p>Done</p>.")).toBe("Done.");
		expect(stripHtml("<p>Done</p>);")).toBe("Done);");
	});

	test("block tags add no space before punctuation in an inline tag", () => {
		expect(stripHtml("<p>Done</p><em>.</em>")).toBe("Done.");
	});

	test("block tags beside code keep the words apart", () => {
		expect(stripHtml("<p>Run</p>`tests`")).toBe("Run `tests`");
		expect(stripHtml("`tests`<p>pass</p>")).toBe("`tests` pass");
	});

	test("inline tags leave the text joined", () => {
		expect(stripHtml("Only on <b>stable</b>builds")).toBe(
			"Only on stablebuilds",
		);
		expect(stripHtml('See <a href="https://x.dev">docs</a>.')).toBe(
			"See docs.",
		);
	});

	test("code keeps its tags", () => {
		expect(stripHtml("`<div>`")).toBe("`<div>`");
	});
});
