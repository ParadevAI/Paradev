import { expect, test } from "bun:test";
import { splitWebLinks } from "./splitWebLinks";

const links = (text: string) =>
	splitWebLinks(text)
		.filter((part) => part.isLink)
		.map((part) => part.text);

test("a link ends before the punctuation of its sentence or Markdown", () => {
	expect(
		links(
			"See https://a.dev/x, (https://b.dev/y). [c](https://c.dev/z) https://d.dev/e_(f) 参照https://g.dev/h。",
		),
	).toEqual([
		"https://a.dev/x",
		"https://b.dev/y",
		"https://c.dev/z",
		"https://d.dev/e_(f)",
		"https://g.dev/h",
	]);
});

test("the parts together are the message", () => {
	const text = "https://a.dev\n\nthen https://b.dev, done";
	expect(
		splitWebLinks(text)
			.map((part) => part.text)
			.join(""),
	).toBe(text);
});
