import { describe, expect, test } from "bun:test";
import { REALTIME_NUDGE_KINDS } from "@superset/shared/realtime";
import { withoutCoveredKinds } from "./withoutCoveredKinds";

describe("withoutCoveredKinds", () => {
	test("drops pull_requests only when cloud_workspaces already refetches it", () => {
		expect(withoutCoveredKinds(REALTIME_NUDGE_KINDS)).toEqual([
			"hosts",
			"cloud_workspaces",
			"environments",
			"automation_runs",
			"plugins",
		]);
		expect(withoutCoveredKinds(["pull_requests"])).toEqual(["pull_requests"]);
	});
});
