import { describe, expect, test } from "bun:test";
import { githubFailureReason } from "./github-errors";

describe("githubFailureReason", () => {
	test("a gh exit gives the first line of its stderr, not the command line", () => {
		const error = Object.assign(
			new Error("Command failed: gh api repos/acme/app/pulls\nHTTP 404"),
			{ stderr: "gh: Not Found (HTTP 404)\nmore\n", cmd: "gh api ..." },
		);
		expect(githubFailureReason(error)).toBe("gh: Not Found (HTTP 404)");
	});

	test("an Octokit error gives its message and status", () => {
		const error = Object.assign(
			new Error("Resource not accessible by integration"),
			{ status: 403 },
		);
		expect(githubFailureReason(error)).toBe(
			"Resource not accessible by integration (status 403)",
		);
	});

	test("a long reason is cut and a non-error is printed", () => {
		expect(githubFailureReason(new Error("x".repeat(500)))).toHaveLength(200);
		expect(githubFailureReason("offline")).toBe("offline");
	});
});
