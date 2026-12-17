import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";
import * as how from "../analytics/onboarding-how";

const COMPLETED = new Date("2026-11-15T00:00:00Z");
const captured: { event: string; properties: Record<string, unknown> }[] = [];
const recorded = new Set<string>();
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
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
	recorded.clear();
});

describe("onboarding.requirements", () => {
	test("returns which steps are met", async () => {
		expect(await callerIn("org-1").requirements()).toEqual({
			github: true,
			environment: false,
			agent: true,
		});
	});

	test("sends nothing when the client turned telemetry off", async () => {
		await callerIn("org-1", {
			"x-superset-client": "desktop/2.0.19",
			"x-superset-telemetry": "off",
		}).requirements();

		expect(captured).toEqual([]);
	});

	test("sends each met step once", async () => {
		const onboarding = callerIn("org-1");
		await onboarding.requirements({ via: "onboarding" });
		await onboarding.requirements();

		expect(
			captured.map(({ event, properties }) => ({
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
		expect(captured[0]?.properties.completed_at).toBe(COMPLETED.toISOString());
	});

	test("is null without an organization the person belongs to", async () => {
		expect(await callerIn(null).requirements()).toBeNull();
		expect(await callerIn("org-2").requirements()).toBeNull();
	});
});
