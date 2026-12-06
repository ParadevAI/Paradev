import { describe, expect, test } from "bun:test";
import { stripHtml } from "./stripHtml";

describe("stripHtml", () => {
	test("block tags keep the words on each side apart", () => {
		expect(
			stripHtml(
				"<details><summary>Screenshots</summary>Taken on an iPhone.</details>",
			),
		).toBe("Screenshots\nTaken on an iPhone.");
		expect(stripHtml("<p>One</p><p>Two</p>")).toBe("One\n\nTwo");
		expect(stripHtml("<pre>one</pre><pre>two</pre>")).toBe("one\n\ntwo");
		expect(stripHtml("<section>one</section><section>two</section>")).toBe(
			"one\n\ntwo",
		);
	});

	test("a paragraph inside a list item keeps its marker", () => {
		expect(stripHtml("- <p>First</p>\n1. <p>Second</p>")).toBe(
			"- First\n\n1. Second",
		);
		expect(stripHtml("- <P>Third</P>")).toBe("- Third");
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
