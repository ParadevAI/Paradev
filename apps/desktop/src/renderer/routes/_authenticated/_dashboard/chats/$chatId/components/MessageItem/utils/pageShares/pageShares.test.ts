import { expect, test } from "bun:test";
import { onlyPageLinks, pageShares } from "./pageShares";

const PLAN = "https://app.example.com/page/q3-plan-ab12";
const NOTES = "https://app.example.com/page/launch-notes-x9";

test("finds each page a message links, once, with the label it was written with", () => {
	expect(
		pageShares(
			`Here is [the Q3 plan](${PLAN}) and the notes: ${NOTES}. Again: <${PLAN}>`,
		),
	).toEqual([
		{ slug: "q3-plan-ab12", href: PLAN, label: "the Q3 plan" },
		{ slug: "launch-notes-x9", href: NOTES, label: null },
	]);
});

test("links that are not pages, and links in code, make no card", () => {
	expect(
		pageShares(
			"See https://app.example.com/pages and `https://app.example.com/page/in-code`",
		),
	).toEqual([]);
	expect(pageShares("```\nhttps://app.example.com/page/fenced\n```")).toEqual(
		[],
	);
});

test("a message is only its page links when nothing else is written", () => {
	expect(onlyPageLinks(` ${PLAN}\n`)).toBe(true);
	expect(onlyPageLinks(`[Q3 plan](${PLAN}) ${NOTES}`)).toBe(true);
	expect(onlyPageLinks(`Done: ${PLAN}`)).toBe(false);
	expect(onlyPageLinks("No links here")).toBe(false);
});
