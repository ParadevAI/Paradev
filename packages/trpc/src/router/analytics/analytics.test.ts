import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";
import * as how from "./onboarding-how";

const captured: { event: string; properties: Record<string, unknown> }[] = [];
const howLookups: unknown[] = [];
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
	},
});
stub(how, {
	onboardingHow: async (_userId: string, _orgId: string, step: unknown) => {
		howLookups.push(step);
		return "teammate";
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
