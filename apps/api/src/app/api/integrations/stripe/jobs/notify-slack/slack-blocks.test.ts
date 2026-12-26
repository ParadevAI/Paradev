import { describe, expect, test } from "bun:test";
import {
	classifyPlanChange,
	type EnrichedSubscription,
	firstSourceFromPersonProperties,
	formatPlanChanged,
	formatSubscriptionCancelled,
	formatSubscriptionStarted,
	type PreviousPlan,
	planLabel,
} from "./slack-blocks";

function createEnrichedSubscription(
	overrides: Partial<EnrichedSubscription> = {},
): EnrichedSubscription {
	return {
		organizationName: "Acme",
		planName: "Pro",
		stripeCustomerId: "cus_123",
		stripeSubscriptionId: "sub_123",
		seatCount: 3,
		pricePerSeatCents: 2000,
		currency: "usd",
		interval: "monthly",
		discount: null,
		accessEndsAt: new Date("2026-05-31T00:00:00.000Z"),
		cancellationDetails: null,
		customerEmail: "founder@acme.com",
		...overrides,
	};
}

describe("formatSubscriptionCancelled", () => {
	const profile = {
		signedUpAt: new Date("2026-04-01T00:00:00.000Z"),
		subscribedAt: new Date("2026-04-03T00:00:00.000Z"),
		firstSource: "Google search",
	};

	test("shows the same subscriber details as a new subscription", () => {
		const enriched = createEnrichedSubscription();
		const blocks = formatSubscriptionCancelled(enriched, profile);

		expect(blocks[1]).toEqual(formatSubscriptionStarted(enriched, profile)[1]);
	});

	test("keeps the escaped source within Slack's field limit", () => {
		const blocks = formatSubscriptionCancelled(createEnrichedSubscription(), {
			...profile,
			firstSource: "&".repeat(500),
		}) as Array<{ fields?: Array<{ text: string }> }>;

		const source = blocks[1]?.fields?.[4]?.text;
		expect(source).toMatch(/^\*First source:\*\n(&amp;)+…$/);
		expect(source?.length).toBeLessThanOrEqual(2000);
	});

	test("includes Stripe cancellation details and the access end date", () => {
		const blocks = formatSubscriptionCancelled(
			createEnrichedSubscription({
				accessEndsAt: new Date(2026, 4, 31),
				cancellationDetails: {
					comment: "Missing an admin approval workflow.",
					feedback: "missing_features",
					reason: "cancellation_requested",
				},
			}),
			profile,
		);

		const serializedBlocks = JSON.stringify(blocks);

		expect(serializedBlocks).toContain("*Access ends:*\\nMay 31, 2026");
		expect(serializedBlocks).toContain(
			"*Cancellation reason:*\\nMissing features",
		);
		expect(serializedBlocks).toContain(
			"*Stripe reason:*\\nCancellation requested",
		);
		expect(serializedBlocks).toContain(
			"*Comment:*\\nMissing an admin approval workflow.",
		);
		expect(serializedBlocks).toContain("*Email:*\\nfounder@acme.com");
	});

	test("renders N/A when the customer email is missing", () => {
		const blocks = formatSubscriptionCancelled(
			createEnrichedSubscription({ customerEmail: null }),
			profile,
		);

		expect(JSON.stringify(blocks)).toContain("*Email:*\\nN/A");
	});

	test("renders unknown Stripe cancellation values without throwing", () => {
		const blocks = formatSubscriptionCancelled(
			createEnrichedSubscription({
				cancellationDetails: {
					comment: null,
					feedback: "pricing_changed",
					reason: "account_closed",
				},
			}),
			profile,
		);

		const serializedBlocks = JSON.stringify(blocks);

		expect(serializedBlocks).toContain(
			"*Cancellation reason:*\\nPricing changed",
		);
		expect(serializedBlocks).toContain("*Stripe reason:*\\nAccount closed");
	});

	test("escapes unknown cancellation feedback and reason values", () => {
		const blocks = formatSubscriptionCancelled(
			createEnrichedSubscription({
				cancellationDetails: {
					comment: null,
					feedback: "<@U123>",
					reason: "<!subteam^S123>",
				},
			}),
			profile,
		);

		const serializedBlocks = JSON.stringify(blocks);

		expect(serializedBlocks).not.toContain("<@U123>");
		expect(serializedBlocks).not.toContain("<!subteam^S123>");
		expect(serializedBlocks).toContain(`&lt;@${"\u200B"}U123&gt;`);
		expect(serializedBlocks).toContain("&lt;!subteam^S123&gt;");
	});

	test("escapes and truncates cancellation comments for Slack", () => {
		const longComment = `<!channel> & <https://example.com|link> ${"a".repeat(510)}`;
		const blocks = formatSubscriptionCancelled(
			createEnrichedSubscription({
				cancellationDetails: {
					comment: longComment,
					feedback: "other",
					reason: "cancellation_requested",
				},
			}),
			profile,
		);

		const serializedBlocks = JSON.stringify(blocks);

		expect(serializedBlocks).toContain("&lt;!channel&gt;");
		expect(serializedBlocks).toContain("&amp;");
		expect(serializedBlocks).toContain("&lt;https://example.com|link&gt;");
		expect(serializedBlocks).toContain("...");
	});
});

describe("planLabel", () => {
	test("capitalizes a known plan", () => {
		expect(planLabel("pro")).toBe("Pro");
	});

	test("falls back to Unknown when the plan is missing", () => {
		expect(planLabel(null)).toBe("Unknown");
		expect(planLabel(undefined)).toBe("Unknown");
	});
});

describe("formatPlanChanged", () => {
	const lineup = [
		{ family: "pro", name: "Pro" },
		{ family: "team", name: "Team" },
	];
	const proMonthly: PreviousPlan = {
		planName: "Pro",
		pricePerSeatCents: 2000,
		interval: "monthly",
		seatCount: 1,
	};
	const proYearly: PreviousPlan = {
		planName: "Pro",
		pricePerSeatCents: 18000,
		interval: "yearly",
		seatCount: 1,
	};

	function headerOf(blocks: unknown[]): string | undefined {
		return (blocks as Array<{ text?: { text: string } }>)[0]?.text?.text;
	}

	function changedFields(blocks: unknown[]): string[] {
		const sections = blocks as Array<{
			fields?: Array<{ text: string }>;
		}>;
		return sections[2]?.fields?.map((field) => field.text) ?? [];
	}

	test("calls a yearly to monthly move on the same tier an interval change", () => {
		const blocks = formatPlanChanged(
			createEnrichedSubscription({ seatCount: 1 }),
			{
				planName: "Pro seat (annual)",
				pricePerSeatCents: 19200,
				interval: "yearly",
				seatCount: 1,
			},
			"yearly",
			lineup,
		);

		expect(headerOf(blocks)).toBe(
			"Billing Interval Changed: yearly -> monthly",
		);
		expect(changedFields(blocks)).toEqual([
			"*Price:*\n$192.00/seat/yr -> $20.00/seat/mo",
			"*Interval:*\nyearly -> monthly",
		]);
	});

	test.each([
		[
			"a yearly plan",
			proYearly,
			{ pricePerSeatCents: 18000, interval: "yearly" },
		],
		["a monthly plan", proMonthly, {}],
	] as const)("reports a seat-only change on %s as a seat change", (_name, previous, current) => {
		const blocks = formatPlanChanged(
			createEnrichedSubscription({ ...current, seatCount: 2 }),
			previous,
			previous.interval,
			lineup,
		);

		expect(headerOf(blocks)).toBe("Seats Changed");
		expect(changedFields(blocks)).toEqual(["*Seats:*\n1 -> 2"]);
	});

	test("calls a move to a higher tier an upgrade and lists only what changed", () => {
		const blocks = formatPlanChanged(
			createEnrichedSubscription({
				planName: "Team",
				pricePerSeatCents: 6000,
				seatCount: 1,
			}),
			proMonthly,
			"monthly",
			lineup,
		);

		expect(headerOf(blocks)).toBe("Plan Upgraded :arrow_up:");
		expect(changedFields(blocks)).toEqual([
			"*Plan:*\nPro -> Team",
			"*Price:*\n$20.00/seat/mo -> $60.00/seat/mo",
		]);
	});

	test("calls a move to a lower tier a downgrade even with more seats", () => {
		const blocks = formatPlanChanged(
			createEnrichedSubscription({ seatCount: 5 }),
			{ ...proMonthly, planName: "Team seat", pricePerSeatCents: 6000 },
			"monthly",
			lineup,
		);

		expect(headerOf(blocks)).toBe("Plan Downgraded :arrow_down:");
		expect(changedFields(blocks)).toContain("*Seats:*\n1 -> 5");
	});

	test("stays neutral when a plan is not in the lineup", () => {
		const blocks = formatPlanChanged(
			createEnrichedSubscription({ planName: "Enterprise", seatCount: 1 }),
			proMonthly,
			"monthly",
			lineup,
		);

		expect(headerOf(blocks)).toBe("Plan Changed");
	});

	test("stays neutral for a price change on the same tier and interval", () => {
		expect(
			classifyPlanChange(
				createEnrichedSubscription({ pricePerSeatCents: 2500, seatCount: 1 }),
				proMonthly,
				lineup,
			),
		).toBe("other");
	});

	test("keeps the generic header without a previous price", () => {
		const blocks = formatPlanChanged(
			createEnrichedSubscription(),
			null,
			"yearly",
		);
		const serialized = JSON.stringify(blocks);

		expect(headerOf(blocks)).toBe("Plan Changed");
		expect(serialized).toContain("yearly -> monthly");
	});
});

describe("formatSubscriptionStarted", () => {
	test("leads with who, plan and total, then source and signup", () => {
		const blocks = formatSubscriptionStarted(createEnrichedSubscription(), {
			signedUpAt: new Date("2026-11-20T23:30:00.000Z"),
			subscribedAt: new Date("2026-11-23T08:00:00.000Z"),
			firstSource: "Google search",
		}) as Array<{ fields?: Array<{ text: string }> }>;

		expect(blocks[1]?.fields?.map((field) => field.text)).toEqual([
			"*Organization:*\nAcme",
			"*Email:*\nfounder@acme.com",
			"*Plan:*\nPro · monthly · 3 seats",
			"*Total:*\n$60.00/mo",
			"*First source:*\nGoogle search",
			"*Signed up:*\n<!date^1795217400^{date_short}|2026-11-20> · subscribed 2 days later",
			"*Price:*\n$20.00/seat/mo",
			"*Discount:*\nNone",
		]);
	});

	test("shows Unknown when the signup date is missing", () => {
		const blocks = formatSubscriptionStarted(createEnrichedSubscription(), {
			signedUpAt: null,
			subscribedAt: new Date("2026-11-23T08:00:00.000Z"),
			firstSource: "Unknown",
		});

		expect(JSON.stringify(blocks)).toContain("*Signed up:*\\nUnknown");
	});
});

describe("firstSourceFromPersonProperties", () => {
	test.each([
		[
			"a search referrer with its landing page",
			{
				$initial_referring_domain: "www.google.com",
				$initial_current_url: "https://paradev.com/compare/herdr-alternative",
			},
			"Google search → paradev.com/compare/herdr-alternative",
		],
		[
			"the UTM source ahead of the referrer",
			{
				$initial_utm_source: "chatgpt.com",
				$initial_referring_domain: "$direct",
				$initial_current_url: "https://paradev.com/",
			},
			"ChatGPT",
		],
		[
			"UTM medium and campaign",
			{
				$initial_utm_source: "reddit",
				$initial_utm_medium: "cpc",
				$initial_utm_campaign: "launch",
				$initial_current_url: "https://paradev.com/",
			},
			"reddit (cpc, launch)",
		],
		[
			"Gemini ahead of the general Google rule",
			{
				$initial_referring_domain: "gemini.google.com",
				$initial_current_url: "https://paradev.com/",
			},
			"Gemini",
		],
		[
			"a Google ad click",
			{
				$initial_gclid: "abc",
				$initial_referring_domain: "www.google.com",
				$initial_current_url: "https://paradev.com/?gclid=abc",
			},
			"Google ad",
		],
		[
			"GitHub as a real source on a marketing page",
			{
				$initial_referring_domain: "github.com",
				$initial_current_url: "https://paradev.com/",
			},
			"GitHub",
		],
		[
			"a direct visit with the self-reported answer",
			{
				$initial_referring_domain: "$direct",
				$initial_current_url: "https://paradev.com/",
				acquisition_source: "friend_or_colleague",
			},
			"Direct · said: Friend or colleague",
		],
		[
			"a sign-in redirect as unknown",
			{
				$initial_referring_domain: "github.com",
				$initial_current_url: "https://app.paradev.com/auth/desktop/success",
			},
			"Unknown (first seen in the app)",
		],
		[
			"a direct first visit to the app as unknown",
			{
				$initial_referring_domain: "$direct",
				$initial_current_url: "https://app.superset.sh/sign-in",
			},
			"Unknown (first seen in the app)",
		],
		[
			"a desktop-only first visit as unknown",
			{
				$initial_referring_domain: "$direct",
				$initial_current_url: "file:///Applications/Paradev.app/index.html",
			},
			"Unknown (first seen in the app)",
		],
	])("reads %s", (_name, properties, expected) => {
		expect(firstSourceFromPersonProperties(properties)).toBe(expected);
	});

	test("says when the person has no analytics profile", () => {
		expect(firstSourceFromPersonProperties(null)).toBe(
			"Unknown (no analytics profile)",
		);
	});
});
