import { describe, expect, test } from "bun:test";
import {
	anchorFor,
	authorBody,
	checkFor,
	hunksOf,
	parseFlags,
	renderInlineComment,
	renderSummary,
	scoreFor,
	unaccountedThreads,
	validateReview,
} from "./review.mjs";

const finding = (severity, extra = {}) => ({
	severity,
	title: "Moved chats lose images",
	body: "The move leaves `attachments` behind.",
	path: "src/move.ts",
	line: 12,
	...extra,
});

describe("scoreFor", () => {
	// Finding counts and the scores Greptile gave them on real pull requests.
	test.each([
		[[], 5],
		[["P2"], 4],
		[["P1", "P2"], 4],
		[["P1", "P1"], 3],
		[["P1", "P1", "P2"], 3],
		[["P1", "P1", "P1"], 2],
		[["P1", "P1", "P1", "P2", "P2"], 2],
		[["P1", "P1", "P1", "P1", "P2"], 1],
		[["P1", "P1", "P1", "P1", "P1", "P2"], 0],
		[["P0"], 0],
	])("%j scores %i", (severities, score) => {
		expect(scoreFor(severities.map((s) => finding(s)))).toBe(score);
	});
});

describe("anchorFor", () => {
	const patch = [
		"@@ -1,3 +1,4 @@",
		" one",
		"-two",
		"+two!",
		"+three",
		" four",
		"@@ -20,2 +21,2 @@",
		" twenty",
		"+new",
		"\\ No newline at end of file",
	].join("\n");
	const files = new Map([["src/move.ts", { patch }]]);

	test("reads the new-file lines of each hunk", () => {
		expect(hunksOf(patch).map((h) => [...h])).toEqual([
			[1, 2, 3, 4],
			[21, 22],
		]);
	});
	test("a range inside one hunk stays a range", () => {
		expect(anchorFor(finding("P1", { startLine: 2, line: 3 }), files)).toEqual({
			kind: "lines",
			start: 2,
			end: 3,
		});
	});
	test("a range crossing hunks collapses to its last line", () => {
		expect(anchorFor(finding("P1", { startLine: 4, line: 21 }), files)).toEqual(
			{
				kind: "line",
				end: 21,
			},
		);
	});
	test("a line outside the diff falls back to the file", () => {
		expect(anchorFor(finding("P1", { line: 10 }), files)).toEqual({
			kind: "file",
		});
	});
	test("a file outside the diff has no anchor", () => {
		expect(anchorFor(finding("P1", { path: "other.ts" }), files)).toEqual({
			kind: "none",
		});
	});
});

describe("rendering", () => {
	test("an inline comment carries its state and a fix prompt", () => {
		const body = renderInlineComment(
			finding("P1", { startLine: 10, security: true }),
		);
		expect(body.split("\n")[0]).toBe(
			'<!-- paradev_review_finding:{"severity":"P1","security":true,"title":"Moved chats lose images"} -->',
		);
		expect(body).toContain('alt="Security"');
		expect(body).toContain("Path: src/move.ts\nLine: 10-12");
		expect(body).toContain("<details><summary>Prompt To Fix With AI</summary>");
	});
	test("the fence outgrows backticks in the body", () => {
		const body = renderInlineComment(
			finding("P2", { body: "``````\ncode\n``````" }),
		);
		expect(body).toContain("```````markdown");
	});
	test("a clean summary has no findings section and names the commit", () => {
		const summary = renderSummary({
			review: {
				impact: "low",
				headline: "Test-only change.",
				verdict: "This appears safe to merge.",
				summary: "Moves a test.",
			},
			findings: [],
			score: 5,
			reviews: 2,
			repo: "acme/app",
			sha: "abc123",
			commitTitle: "test(host-service): check owned shell pipes directly",
		});
		expect(summary).toContain("<h2>Confidence Score: 5/5</h2>");
		expect(summary).toContain("**[Low impact]** Test-only change.");
		expect(summary).not.toContain("<h2>Findings</h2>");
		expect(summary).toContain(
			'<!-- paradev_review_state:{"score":5,"sha":"abc123","reviews":2} -->',
		);
		expect(summary).toContain(
			'Reviews (2) · Last reviewed commit: ["test(host-service): check owned shell pi..."](https://github.com/acme/app/commit/abc123)',
		);
	});
});

test("the check passes only at the pass score", () => {
	const findings = [finding("P1"), finding("P2")];
	expect(checkFor({ score: 4, findings, passScore: 5 })).toEqual({
		conclusion: "failure",
		title: "4/5 · 1 P1, 1 P2",
	});
	expect(checkFor({ score: 4, findings, passScore: 4 }).conclusion).toBe(
		"success",
	);
	const p2Only = [finding("P2"), finding("P2")];
	expect(
		checkFor({ score: 4, findings: p2Only, passScore: 5, allowP2: true })
			.conclusion,
	).toBe("success");
	expect(
		checkFor({ score: 4, findings, passScore: 5, allowP2: true }).conclusion,
	).toBe("failure");
	expect(checkFor({ score: 5, findings: [], passScore: 5 }).title).toBe(
		"5/5 · no findings",
	);
});

test("an open finding must be carried or resolved", () => {
	const open = [{ threadId: "a" }, { threadId: "b" }, { threadId: "c" }];
	const review = {
		findings: [finding("P1", { threadId: "a" })],
		resolved: ["b"],
	};
	expect(unaccountedThreads(open, review)).toEqual([{ threadId: "c" }]);
});

test("validateReview names what is wrong", () => {
	expect(
		validateReview({
			impact: "huge",
			headline: "x",
			verdict: "x",
			summary: "x",
			findings: [finding("P3", { startLine: 20 })],
		}),
	).toEqual([
		"impact must be one of low, medium, high, critical",
		"findings[0].severity must be P0, P1 or P2",
		"findings[0].startLine must not be after line",
	]);
});

test("parseFlags reads values and switches", () => {
	expect(parseFlags(["--pr", "12", "--dry-run", "--out", "dir"])).toEqual({
		pr: "12",
		"dry-run": true,
		out: "dir",
	});
});

test("authorBody drops what review bots appended", () => {
	const body = [
		"Fixes paging.",
		"",
		"<!-- This is an auto-generated description by cubic. -->",
		"## Summary by cubic",
		"Bot text.",
		"<!-- End of auto-generated description by cubic. -->",
		"",
		"Tested by hand.",
		"<!-- This is an auto-generated comment: release notes by coderabbit.ai -->",
		"More bot text.",
	].join("\n");
	expect(authorBody(body)).toBe("Fixes paging.\n\nTested by hand.");
	expect(authorBody(null)).toBe("");
});
