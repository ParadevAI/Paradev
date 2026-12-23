import { expect, test } from "bun:test";
import { eventTitle } from "./eventTitle";

const github = (
	eventType: string,
	payload: unknown,
	title = "Fix the flaky deploy",
) => ({
	provider: "github",
	eventType,
	title,
	payload,
});

test("a pull request reads as its number, what happened and its title", () => {
	expect(
		eventTitle(
			github("pull_request.opened", { pull_request: { number: 482 } }),
			"PR review",
		),
	).toBe("PR #482 opened: Fix the flaky deploy");
	expect(
		eventTitle(
			github("pull_request.ready_for_review", {
				pull_request: { number: 7 },
			}),
			"PR review",
		),
	).toBe("PR #7 ready for review: Fix the flaky deploy");
});

test("an issue, a comment and a review name what they are on", () => {
	expect(
		eventTitle(github("issues.opened", { issue: { number: 12 } }), "x"),
	).toBe("Issue #12 opened: Fix the flaky deploy");
	expect(
		eventTitle(github("issue_comment.created", { issue: { number: 12 } }), "x"),
	).toBe("Comment on #12: Fix the flaky deploy");
	expect(
		eventTitle(
			github("pull_request_review.submitted", {
				pull_request: { number: 482 },
			}),
			"x",
		),
	).toBe("Review on PR #482: Fix the flaky deploy");
});

test("other events keep their own title, and a schedule run is the automation's name", () => {
	expect(
		eventTitle(
			{
				provider: "sentry",
				eventType: "issue.created",
				title: "TypeError: x is undefined",
				payload: {},
			},
			"Errors",
		),
	).toBe("TypeError: x is undefined");
	expect(eventTitle(github("push", null, "refs/heads/main"), "x")).toBe(
		"refs/heads/main",
	);
	expect(eventTitle(null, "Morning digest")).toBe("Morning digest");
});

test("a long title is cut", () => {
	const title = eventTitle(
		{ provider: "linear", eventType: "x", title: "a".repeat(500), payload: {} },
		"x",
	);
	expect(title.length).toBe(200);
	expect(title.endsWith("…")).toBe(true);
});
