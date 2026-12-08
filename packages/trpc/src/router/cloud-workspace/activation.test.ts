import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import { userError } from "../../i18n-error";
import * as analytics from "../../lib/analytics";
import {
	cloudActivationTracking,
	cloudCreateFailureReason,
} from "./activation";
import * as priorDays from "./prior-cloud-days";

const captured: unknown[] = [];
stub(analytics.posthog, {
	capture: (event: unknown) => {
		captured.push(event);
	},
	flush: async () => {},
});
stub(priorDays, { priorCloudWorkspaceDays: async () => 2 });

beforeEach(() => {
	captured.length = 0;
});

const PERSON = { client: null, agentCaller: null, sandboxCaller: null };
const IDS = { userId: "user-1", organizationId: "org-1" };

function refusal(i18nKey: string) {
	return userError({ code: "FORBIDDEN", message: "refused", i18nKey });
}

describe("cloudCreateFailureReason", () => {
	test("names the refusal a person hit", () => {
		expect(
			cloudCreateFailureReason(
				refusal("serverError.cloudWorkspace.usageLimitReached"),
			),
		).toBe("usage_limit");
		expect(
			cloudCreateFailureReason(
				refusal("serverError.cloudWorkspace.environmentHasNoRepositories"),
			),
		).toBe("no_repos");
		expect(
			cloudCreateFailureReason(
				refusal("serverError.cloudWorkspace.cloudSandboxesAreInternalOnly"),
			),
		).toBe("needs_paid_plan");
	});

	test("calls any other failure other", () => {
		expect(cloudCreateFailureReason(new Error("boom"))).toBe("other");
		expect(
			cloudCreateFailureReason(refusal("serverError.something.else")),
		).toBe("other");
	});
});

describe("cloudActivationTracking", () => {
	test("sends a person's create with the surface and their prior days", async () => {
		await cloudActivationTracking(
			{
				...PERSON,
				client: { product: "desktop", version: "1.0.0" },
			},
			IDS,
		).created();
		expect(captured).toEqual([
			{
				distinctId: "user-1",
				event: "workspace_created",
				properties: {
					host_kind: "cloud",
					source: "api",
					surface: "desktop",
					prior_cloud_workspace_days: 2,
				},
				groups: { organization: "org-1" },
			},
		]);
	});

	test("calls a create with no client header web", async () => {
		await cloudActivationTracking(PERSON, IDS).created();
		expect(captured).toMatchObject([{ properties: { surface: "web" } }]);
	});

	test("sends a refusal with its reason and throws it on", () => {
		const error = refusal("serverError.cloudWorkspace.cloudNeedsPaidPlan");
		expect(() => cloudActivationTracking(PERSON, IDS).failed(error)).toThrow(
			error,
		);
		expect(captured).toMatchObject([
			{
				event: "workspace_create_failed",
				properties: { reason: "needs_paid_plan", host_kind: "cloud" },
			},
		]);
	});

	test.each([
		["an MCP agent", { agentCaller: { transport: "mcp", label: null } }],
		["a cloud box", { sandboxCaller: { workspaceId: "ws-1" } }],
		[
			"a CLI an agent runs",
			{ client: { product: "cli", version: "1.0.0", agent: true } },
		],
		[
			"a person with telemetry off",
			{ client: { product: "desktop", version: "1.0.0", telemetryOff: true } },
		],
	])("sends nothing for %s", async (_, ctx) => {
		const tracking = cloudActivationTracking(
			{ ...PERSON, ...ctx } as never,
			IDS,
		);
		await tracking.created();
		const error = new Error("boom");
		expect(() => tracking.failed(error)).toThrow(error);
		expect(captured).toEqual([]);
	});
});
