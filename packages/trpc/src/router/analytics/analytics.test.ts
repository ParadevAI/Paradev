import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as analytics from "../../lib/analytics";

const captured: {
	distinctId: string;
	event: string;
	properties: Record<string, unknown>;
	groups?: Record<string, string>;
}[] = [];
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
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
			session: { activeOrganizationId: "org-1", plan: "pro" },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

beforeEach(() => {
	captured.length = 0;
});

describe("analytics.captureEvent", () => {
	test("forwards an event with its source, plan and organization", async () => {
		expect(
			await caller.analytics.captureEvent({
				source: "desktop",
				event: "something_else",
				properties: { step: "github" },
			}),
		).toEqual({ ok: true });

		expect(captured).toEqual([
			{
				distinctId: "user-1",
				event: "something_else",
				properties: {
					step: "github",
					source: "desktop",
					plan: "pro",
					active_organization_id: "org-1",
				},
				groups: { organization: "org-1" },
			},
		]);
	});

	test("drops onboarding_requirement_met from released desktops, because the API sends it", async () => {
		expect(
			await caller.analytics.captureEvent({
				source: "desktop",
				event: "onboarding_requirement_met",
				properties: { flow: "pro", step: "github", via: "onboarding" },
			}),
		).toEqual({ ok: true });

		expect(captured).toEqual([]);
	});
});
