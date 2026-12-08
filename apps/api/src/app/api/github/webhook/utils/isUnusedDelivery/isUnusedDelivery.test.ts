import { describe, expect, test } from "bun:test";
import { triggerMatches } from "@superset/shared/automation-matching";
import { githubTriggerEventValues } from "@superset/shared/automation-triggers";
import {
	type GithubPayload,
	matchableFrom,
	qualifiedEventType,
} from "../../normalizeGithubDelivery";
import { isUnusedDelivery } from "./isUnusedDelivery";

const ACTIONS: Record<string, string[]> = {
	check_run: ["created", "completed", "rerequested", "requested_action"],
	check_suite: ["requested", "rerequested", "completed"],
	workflow_run: ["requested", "in_progress", "completed"],
};
const CONCLUSIONS = [
	"success",
	"failure",
	"cancelled",
	"neutral",
	"skipped",
	"timed_out",
	"action_required",
	"stale",
	undefined,
];

function ciDeliveries(): Array<{ eventType: string; payload: GithubPayload }> {
	const deliveries: Array<{ eventType: string; payload: GithubPayload }> = [];
	for (const [eventType, actions] of Object.entries(ACTIONS)) {
		for (const action of actions) {
			for (const conclusion of CONCLUSIONS) {
				for (const pullRequests of [[], [{ number: 1 }]]) {
					deliveries.push({
						eventType,
						payload: {
							action,
							repository: { id: 42 },
							workflow_run: { conclusion },
							check_suite: { conclusion },
							check_run: { pull_requests: pullRequests },
						},
					});
				}
			}
		}
	}
	return deliveries;
}

const anyScope = { mode: "any" } as const;

function matchingTriggers(eventType: string, payload: GithubPayload) {
	const event = matchableFrom(
		payload,
		qualifiedEventType(eventType, payload),
		"42",
		null,
	);
	return githubTriggerEventValues.filter(
		(trigger) =>
			triggerMatches(
				{
					kind: "github",
					event: trigger,
					repositories: anyScope,
					branches: anyScope,
					labels: anyScope,
					actor: anyScope,
					includeForks: true,
				} as Parameters<typeof triggerMatches>[0],
				event,
			).matches,
	);
}

describe("isUnusedDelivery", () => {
	test("skips workflow runs and check suites that have not completed", () => {
		expect(isUnusedDelivery("workflow_run", { action: "requested" })).toBe(
			true,
		);
		expect(isUnusedDelivery("workflow_run", { action: "in_progress" })).toBe(
			true,
		);
		expect(isUnusedDelivery("check_suite", { action: "requested" })).toBe(true);
	});

	test("keeps completed workflow runs and check suites for triggers", () => {
		expect(
			isUnusedDelivery("workflow_run", {
				action: "completed",
				workflow_run: { conclusion: "failure" },
			}),
		).toBe(false);
		expect(isUnusedDelivery("check_suite", { action: "completed" })).toBe(
			false,
		);
	});

	test("skips check runs only when they name no pull request", () => {
		expect(
			isUnusedDelivery("check_run", {
				action: "completed",
				check_run: { pull_requests: [] },
			}),
		).toBe(true);
		expect(
			isUnusedDelivery("check_run", {
				action: "completed",
				check_run: { pull_requests: [{ number: 7 }] },
			}),
		).toBe(false);
	});

	test("never skips other event types", () => {
		expect(isUnusedDelivery("pull_request", { action: "edited" })).toBe(false);
		expect(isUnusedDelivery("installation", { action: "deleted" })).toBe(false);
	});

	test("keeps every CI delivery that any GitHub trigger can match", () => {
		const matched = new Set<string>();
		for (const { eventType, payload } of ciDeliveries()) {
			const triggers = matchingTriggers(eventType, payload);
			for (const trigger of triggers) matched.add(trigger);
			if (triggers.length > 0) {
				expect({
					eventType,
					payload,
					unused: isUnusedDelivery(eventType, payload),
				}).toEqual({ eventType, payload, unused: false });
			}
		}
		expect([...matched].sort()).toEqual([
			"checks_completed",
			"workflow_run.any",
			"workflow_run.cancelled",
			"workflow_run.failure",
			"workflow_run.success",
		]);
	});

	test("keeps every check run that names a pull request for the checks handler", () => {
		for (const { eventType, payload } of ciDeliveries()) {
			if (eventType !== "check_run") continue;
			if ((payload.check_run?.pull_requests?.length ?? 0) === 0) continue;
			expect(isUnusedDelivery(eventType, payload)).toBe(false);
		}
	});
});
