import { beforeEach, describe, expect, test } from "bun:test";
import * as billing from "@superset/auth/billing";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";
import * as how from "../analytics/onboarding-how";

const COMPLETED = new Date("2026-11-15T00:00:00Z");
const captured: {
	event: string;
	timestamp?: Date;
	properties: Record<string, unknown>;
}[] = [];
const groupsIdentified: {
	groupType: string;
	groupKey: string;
	properties?: Record<string, unknown>;
}[] = [];
const recorded = new Set<string>();
let cloudAccess = true;
let workspaceCreated = false;
stub(billing, {
	organizationBilling: async () => ({
		cloudAccess,
		planTier: "pro",
		autumnPlanId: "pro_v2",
	}),
});
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
	},
	groupIdentify: (message: (typeof groupsIdentified)[number]) => {
		groupsIdentified.push(message);
	},
});
stub(how, {
	proRequirements: async (_userId: string, organizationId: string) =>
		organizationId === "org-1"
			? {
					github: { how: "teammate", completedAt: COMPLETED },
					environment: null,
					agent: { how: "self", completedAt: COMPLETED },
				}
			: null,
	hasCloudWorkspace: async () => workspaceCreated,
	recordRequirementMet: async (
		_userId: string,
		_orgId: string,
		step: string,
	) => {
		if (recorded.has(step)) return false;
		recorded.add(step);
		return true;
	},
});

const { onboardingRouter } = await import("./onboarding");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

function callerIn(
	activeOrganizationId: string | null,
	headers: Record<string, string> = {},
) {
	return createCallerFactory(
		createTRPCRouter({ onboarding: onboardingRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: "user-1", email: "user@example.com" },
				session: { activeOrganizationId },
			} as never,
			auth: {} as never,
			headers: new Headers(headers),
			sandboxCaller: null,
		}),
	).onboarding;
}

beforeEach(() => {
	captured.length = 0;
	groupsIdentified.length = 0;
	recorded.clear();
	cloudAccess = true;
	workspaceCreated = false;
});

const stepEvents = () =>
	captured.filter(({ event }) => event === "onboarding_requirement_met");

describe("onboarding.requirements", () => {
	test("returns which steps are met", async () => {
		expect(await callerIn("org-1").requirements()).toEqual({
			github: true,
			environment: false,
			agent: true,
			eligible: true,
		});
	});

	test("sends nothing when the client turned telemetry off, and still says who is eligible", async () => {
		const result = await callerIn("org-1", {
			"x-superset-client": "desktop/2.0.19",
			"x-superset-telemetry": "off",
		}).requirements();

		expect(captured).toEqual([]);
		expect(groupsIdentified).toEqual([]);
		expect(result?.eligible).toBe(true);
	});

	test("sends each met step once", async () => {
		const onboarding = callerIn("org-1");
		await onboarding.requirements({ via: "onboarding" });
		await onboarding.requirements();

		expect(
			stepEvents().map(({ event, properties }) => ({
				event,
				step: properties.step,
				how: properties.how,
				via: properties.via,
			})),
		).toEqual([
			{
				event: "onboarding_requirement_met",
				step: "github",
				how: "teammate",
				via: "onboarding",
			},
			{
				event: "onboarding_requirement_met",
				step: "agent",
				how: "self",
				via: "onboarding",
			},
		]);
		expect(stepEvents()[0]?.properties.completed_at).toBe(
			COMPLETED.toISOString(),
		);
	});

	test("sends eligibility once, before the steps, and puts the plan on the organization", async () => {
		const onboarding = callerIn("org-1");
		await onboarding.requirements();
		await onboarding.requirements();

		const eligible = captured.filter(
			({ event }) => event === "cloud_onboarding_eligible",
		);
		expect(eligible).toHaveLength(1);
		expect(eligible[0]?.properties).toMatchObject({
			plan_tier: "pro",
			autumn_plan_id: "pro_v2",
			steps_met: ["github", "agent"],
		});
		expect(groupsIdentified[0]).toEqual({
			groupType: "organization",
			groupKey: "org-1",
			properties: { plan_tier: "pro", autumn_plan_id: "pro_v2" },
		});
		expect(eligible[0]?.timestamp?.getTime()).toBeLessThan(
			stepEvents()[0]?.timestamp?.getTime() ?? 0,
		);
	});

	test("is not eligible without cloud access or with a cloud workspace, and sends nothing", async () => {
		cloudAccess = false;
		expect((await callerIn("org-1").requirements())?.eligible).toBe(false);
		cloudAccess = true;
		workspaceCreated = true;
		expect((await callerIn("org-1").requirements())?.eligible).toBe(false);

		expect(captured).toEqual([]);
		expect(recorded.size).toBe(0);
	});

	test("sends the steps met earlier once the person becomes eligible", async () => {
		cloudAccess = false;
		await callerIn("org-1").requirements();
		cloudAccess = true;
		await callerIn("org-1").requirements();

		expect(stepEvents().map(({ properties }) => properties.step)).toEqual([
			"github",
			"agent",
		]);
	});

	test("is null without an organization the person belongs to", async () => {
		expect(await callerIn(null).requirements()).toBeNull();
		expect(await callerIn("org-2").requirements()).toBeNull();
	});
});
