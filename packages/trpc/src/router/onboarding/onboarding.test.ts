import { beforeEach, describe, expect, test } from "bun:test";
import * as billing from "@superset/auth/billing";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";
import * as how from "../analytics/onboarding-how";

const COMPLETED = new Date("2026-11-15T00:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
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
let firstWorkspaceAt: Date | null = null;
let workspaceLookupFails = false;
let eligibleRecordFails = false;
let environmentMet = false;
let requirementLookups = 0;
stub(billing, {
	organizationBilling: async () => ({
		cloudAccess,
		planTier: "pro",
		autumnPlanId: "pro_v2",
	}),
});
// No sampled `api_procedure_called` event among the captured ones.
stub(Math, { random: () => 1 });
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
	},
	groupIdentify: (message: (typeof groupsIdentified)[number]) => {
		groupsIdentified.push(message);
	},
	flush: async () => {},
});
stub(how, {
	proRequirements: async (_userId: string, organizationId: string) => {
		requirementLookups += 1;
		return organizationId === "org-1"
			? {
					github: { how: "teammate", completedAt: COMPLETED },
					environment: environmentMet
						? { how: "self", completedAt: COMPLETED }
						: null,
					agent: { how: "self", completedAt: COMPLETED },
				}
			: null;
	},
	firstCloudWorkspaceAt: async () => {
		if (workspaceLookupFails) throw new Error("database unavailable");
		return firstWorkspaceAt;
	},
	recordRequirementMet: async (
		_userId: string,
		_orgId: string,
		step: string,
	) => {
		if (step === "eligible" && eligibleRecordFails) {
			throw new Error("database unavailable");
		}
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
				session: { activeOrganizationId, plan: "free" },
			} as never,
			auth: {} as never,
			headers: new Headers(headers),
			sandboxCaller: null,
		}),
	);
}

beforeEach(() => {
	captured.length = 0;
	groupsIdentified.length = 0;
	recorded.clear();
	cloudAccess = true;
	firstWorkspaceAt = null;
	workspaceLookupFails = false;
	eligibleRecordFails = false;
	environmentMet = false;
	requirementLookups = 0;
});

const stepEvents = () =>
	captured.filter(({ event }) => event === "onboarding_requirement_met");

describe("onboarding.requirements", () => {
	test("returns which steps are met", async () => {
		expect(await callerIn("org-1").onboarding.requirements()).toEqual({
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
		}).onboarding.requirements();

		expect(captured).toEqual([]);
		expect(groupsIdentified).toEqual([]);
		expect(result?.eligible).toBe(true);
	});

	test("sends each met step once", async () => {
		const { onboarding } = callerIn("org-1");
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

	test("sends eligibility once, before the steps, and puts the plan on the organization only when it sends something", async () => {
		const { onboarding } = callerIn("org-1");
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
		expect(groupsIdentified).toEqual([
			{
				groupType: "organization",
				groupKey: "org-1",
				properties: { plan_tier: "pro", autumn_plan_id: "pro_v2" },
			},
		]);
		expect(eligible[0]?.timestamp?.getTime()).toBeLessThan(
			stepEvents()[0]?.timestamp?.getTime() ?? 0,
		);
	});

	test("sends and records no step when eligibility cannot be recorded, and still answers", async () => {
		eligibleRecordFails = true;
		const result = await callerIn("org-1").onboarding.requirements();

		expect(captured).toEqual([]);
		expect(recorded.size).toBe(0);
		expect(result).toEqual({
			github: true,
			environment: false,
			agent: true,
			eligible: true,
		});
	});

	test("is not eligible without cloud access or with a cloud workspace past the funnel window, and sends nothing", async () => {
		cloudAccess = false;
		expect((await callerIn("org-1").onboarding.requirements())?.eligible).toBe(
			false,
		);
		cloudAccess = true;
		firstWorkspaceAt = new Date(Date.now() - 31 * DAY_MS);
		expect((await callerIn("org-1").onboarding.requirements())?.eligible).toBe(
			false,
		);

		expect(captured).toEqual([]);
		expect(recorded.size).toBe(0);
	});

	test("sends the steps met earlier once the person becomes eligible", async () => {
		cloudAccess = false;
		await callerIn("org-1").onboarding.requirements();
		cloudAccess = true;
		await callerIn("org-1").onboarding.requirements();

		expect(stepEvents().map(({ properties }) => properties.step)).toEqual([
			"github",
			"agent",
		]);
	});

	test("says eligibility is unknown, and sends nothing, when it cannot be checked", async () => {
		workspaceLookupFails = true;
		const result = await callerIn("org-1").onboarding.requirements();

		expect(result?.eligible).toBeNull();
		expect(captured).toEqual([]);
	});

	test("sends the plan of the organization on the event, not the session's", async () => {
		await callerIn("org-1").onboarding.requirements();

		expect(captured.map(({ properties }) => properties.plan)).toEqual([
			"pro",
			"pro",
			"pro",
		]);
	});

	test("says which app asked, so funnels can break down by it", async () => {
		await callerIn("org-1", {
			"x-superset-client": "desktop/2.0.19",
		}).onboarding.requirements();

		expect(
			captured.map(({ properties }) => [
				properties.app_name,
				properties.app_version,
			]),
		).toEqual([
			["desktop", "2.0.19"],
			["desktop", "2.0.19"],
			["desktop", "2.0.19"],
		]);
	});

	test("is null without an organization the person belongs to", async () => {
		expect(await callerIn(null).onboarding.requirements()).toBeNull();
		expect(await callerIn("org-2").onboarding.requirements()).toBeNull();
	});

	test("still sends a step met together with the first cloud workspace", async () => {
		const { onboarding } = callerIn("org-1");
		await onboarding.requirements();
		environmentMet = true;
		firstWorkspaceAt = new Date();
		const result = await onboarding.requirements();

		expect(result?.eligible).toBe(false);
		expect(stepEvents().map(({ properties }) => properties.step)).toEqual([
			"github",
			"agent",
			"environment",
		]);
	});

	test("does not look up the steps for someone who is not eligible", async () => {
		cloudAccess = false;
		const result = await callerIn("org-1").onboarding.requirements();

		expect(result?.eligible).toBe(false);
		expect(requirementLookups).toBe(0);
	});
});
