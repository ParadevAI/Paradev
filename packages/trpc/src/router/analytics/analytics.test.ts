import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";
import * as how from "./onboarding-how";

const captured: { event: string; properties: Record<string, unknown> }[] = [];
const howLookups: unknown[] = [];
const recorded = new Set<string>();
const unmet = new Set<string>();
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
	},
});
stub(how, {
	metRequirement: async (_userId: string, _orgId: string, step: string) => {
		howLookups.push(step);
		return unmet.has(step)
			? null
			: { how: "teammate", completedAt: new Date("2026-11-01") };
	},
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

const { analyticsRouter } = await import("./analytics");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const caller = createCallerFactory(
	createTRPCRouter({ analytics: analyticsRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: "org-1" },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

beforeEach(() => {
	captured.length = 0;
	howLookups.length = 0;
	recorded.clear();
	unmet.clear();
});

describe("analytics.captureEvent", () => {
	test("adds who met an onboarding requirement", async () => {
		await caller.analytics.captureEvent({
			source: "desktop",
			event: "onboarding_requirement_met",
			properties: { flow: "pro", step: "github", via: "onboarding" },
		});

		expect(howLookups).toEqual(["github"]);
		expect(captured[0]?.properties).toMatchObject({
			flow: "pro",
			step: "github",
			via: "onboarding",
			how: "teammate",
			source: "desktop",
		});
	});

	test("leaves the once-per-step record to onboarding.requirements", async () => {
		const met = {
			source: "desktop",
			event: "onboarding_requirement_met",
			properties: { flow: "pro", step: "github", via: "product" },
		};
		await caller.analytics.captureEvent(met);
		await caller.analytics.captureEvent(met);

		expect(captured).toHaveLength(2);
		expect(recorded.size).toBe(0);
	});

	test("forwards a requirement the server cannot confirm, without how", async () => {
		unmet.add("agent");
		await caller.analytics.captureEvent({
			source: "desktop",
			event: "onboarding_requirement_met",
			properties: { flow: "pro", step: "agent", via: "onboarding" },
		});

		expect(captured).toHaveLength(1);
		expect(captured[0]?.properties).not.toHaveProperty("how");
	});

	test("looks nothing up for other events", async () => {
		await caller.analytics.captureEvent({
			source: "desktop",
			event: "something_else",
			properties: { step: "github" },
		});

		expect(howLookups).toEqual([]);
		expect(captured[0]?.properties).not.toHaveProperty("how");
	});
});
