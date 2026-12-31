import { expect, test } from "bun:test";
import { pullRequestParams } from "./pullRequestParams";

const pullRequest = { workspaceId: "w1", pullNumber: 7 };

test("a pull request's sheets stay on its own repository", () => {
	expect(
		pullRequestParams({ ...pullRequest, owner: "acme", repo: "api" }),
	).toEqual({ id: "w1", pullRequestId: "7", owner: "acme", repo: "api" });
});

test("a repository that is not known is left to the workspace's project", () => {
	expect(
		pullRequestParams({ ...pullRequest, owner: "acme", repo: null }),
	).toEqual({ id: "w1", pullRequestId: "7" });
});
