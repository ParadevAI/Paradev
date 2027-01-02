import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { NormalizedPR } from "../../types";
import { PRHeader } from "./PRHeader";

function renderHeader(pr: Pick<NormalizedPR, "state" | "reviewDecision">) {
	return renderToStaticMarkup(
		<PRHeader
			pr={{
				number: 20,
				url: "https://github.com/acme/app/pull/20",
				title: "Merge main into dev",
				checksStatus: "none",
				checks: [],
				...pr,
			}}
		/>,
	);
}

describe("PRHeader review badge", () => {
	test.each([
		"merged",
		"closed",
	] as const)("a %s PR that got no review has no pending badge", (state) => {
		expect(renderHeader({ state, reviewDecision: "pending" })).not.toContain(
			"Review pending",
		);
	});

	test("a merged PR keeps the decision it got", () => {
		expect(
			renderHeader({ state: "merged", reviewDecision: "approved" }),
		).toContain("Approved");
	});

	test.each([
		"open",
		"draft",
		"queued",
	] as const)("a %s PR with no review is pending", (state) => {
		expect(renderHeader({ state, reviewDecision: "pending" })).toContain(
			"Review pending",
		);
	});
});
