import type Stripe from "stripe";

// --- Helpers ---

export function formatPrice(cents: number): string {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: "USD",
	}).format(cents / 100);
}

export function planLabel(plan: string | null | undefined): string {
	if (!plan) return "Unknown";
	return `${plan.charAt(0).toUpperCase()}${plan.slice(1)}`;
}

export interface DiscountInfo {
	name: string;
	percentOff: number | null;
	amountOff: number | null;
}

export const cancellationFeedbackValues = [
	"customer_service",
	"low_quality",
	"missing_features",
	"other",
	"switched_service",
	"too_complex",
	"too_expensive",
	"unused",
] as const;

export const cancellationReasonValues = [
	"cancellation_requested",
	"payment_disputed",
	"payment_failed",
] as const;

export interface CancellationDetails {
	comment?: string | null;
	feedback?: string | null;
	reason?: string | null;
}

export function getDiscountInfo(
	stripeSub: Stripe.Subscription,
): DiscountInfo | null {
	const discount = stripeSub.discounts?.[0];
	if (!discount || typeof discount === "string") return null;

	const coupon = discount.source?.coupon;
	if (!coupon || typeof coupon === "string") return null;

	return {
		name: coupon.name ?? coupon.id,
		percentOff: coupon.percent_off,
		amountOff: coupon.amount_off,
	};
}

export function applyDiscount(
	totalCents: number,
	discount: DiscountInfo | null,
): number {
	if (!discount) return totalCents;
	if (discount.percentOff) {
		return Math.round(totalCents * (1 - discount.percentOff / 100));
	}
	if (discount.amountOff) {
		return Math.max(0, totalCents - discount.amountOff);
	}
	return totalCents;
}

function stripeDashboardButtons(
	customerId: string,
	subscriptionId?: string,
): unknown {
	const elements: {
		type: string;
		text: { type: string; text: string };
		url: string;
	}[] = [
		{
			type: "button",
			text: { type: "plain_text", text: "View Customer" },
			url: `https://dashboard.stripe.com/customers/${customerId}`,
		},
	];

	if (subscriptionId) {
		elements.push({
			type: "button",
			text: { type: "plain_text", text: "View Subscription" },
			url: `https://dashboard.stripe.com/subscriptions/${subscriptionId}`,
		});
	}

	return { type: "actions", elements };
}

// --- Enriched data passed to formatters ---

export interface EnrichedSubscription {
	organizationName: string;
	planName: string;
	stripeCustomerId: string;
	stripeSubscriptionId: string;
	seatCount: number;
	pricePerSeatCents: number;
	currency: string;
	interval: "monthly" | "yearly";
	discount: DiscountInfo | null;
	accessEndsAt: Date | null;
	cancellationDetails: CancellationDetails | null;
	customerEmail: string | null;
}

export interface SubscriberProfile {
	signedUpAt: Date | null;
	subscribedAt: Date;
	firstSource: string;
}

// --- Shared field builders ---

const intervalLabel = (interval: "monthly" | "yearly") =>
	interval === "yearly" ? "yr" : "mo";

function priceField(enriched: EnrichedSubscription): string {
	return `*Price:*\n${formatPrice(enriched.pricePerSeatCents)}/seat/${intervalLabel(enriched.interval)}`;
}

function discountField(enriched: EnrichedSubscription): string {
	if (!enriched.discount) return "*Discount:*\nNone";
	const desc = enriched.discount.percentOff
		? `${enriched.discount.percentOff}% off`
		: `${formatPrice(enriched.discount.amountOff ?? 0)} off`;
	return `*Discount:*\n${enriched.discount.name} (${desc})`;
}

function totalField(enriched: EnrichedSubscription): string {
	const subtotal = enriched.pricePerSeatCents * enriched.seatCount;
	const total = applyDiscount(subtotal, enriched.discount);
	const suffix = intervalLabel(enriched.interval);
	if (enriched.discount && total !== subtotal) {
		return `*Total:*\n${formatPrice(total)}/${suffix} (was ${formatPrice(subtotal)}/${suffix})`;
	}
	return `*Total:*\n${formatPrice(total)}/${suffix}`;
}

const cancellationFeedbackLabels = {
	customer_service: "Customer service",
	low_quality: "Low quality",
	missing_features: "Missing features",
	other: "Other",
	switched_service: "Switched service",
	too_complex: "Too complex",
	too_expensive: "Too expensive",
	unused: "Unused",
} satisfies Record<(typeof cancellationFeedbackValues)[number], string>;

const cancellationReasonLabels = {
	cancellation_requested: "Cancellation requested",
	payment_disputed: "Payment disputed",
	payment_failed: "Payment failed",
} satisfies Record<(typeof cancellationReasonValues)[number], string>;

const maxCancellationCommentLength = 500;

function escapeSlackMrkdwn(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll("@", "@\u200B");
}

function humanizeStripeValue(
	value: string | null | undefined,
	labels: Record<string, string>,
): string {
	if (!value) return "N/A";

	const fallback = value.split("_").filter(Boolean).join(" ");
	const humanized =
		labels[value] ?? `${fallback.charAt(0).toUpperCase()}${fallback.slice(1)}`;

	return escapeSlackMrkdwn(humanized);
}

function formatCancellationComment(comment: string | null | undefined): string {
	const trimmed = comment?.trim();
	if (!trimmed) return "N/A";

	const normalized = trimmed.replace(/\s+/g, " ");
	const truncated =
		normalized.length > maxCancellationCommentLength
			? `${normalized.slice(0, maxCancellationCommentLength - 3)}...`
			: normalized;

	return escapeSlackMrkdwn(truncated);
}

function cancellationDetailsBlock(
	cancellationDetails: CancellationDetails | null,
): unknown {
	const feedback = humanizeStripeValue(
		cancellationDetails?.feedback,
		cancellationFeedbackLabels,
	);
	const reason = humanizeStripeValue(
		cancellationDetails?.reason,
		cancellationReasonLabels,
	);
	const comment = formatCancellationComment(cancellationDetails?.comment);

	return {
		type: "section",
		fields: [
			{ type: "mrkdwn", text: `*Cancellation reason:*\n${feedback}` },
			{ type: "mrkdwn", text: `*Stripe reason:*\n${reason}` },
			{ type: "mrkdwn", text: `*Comment:*\n${comment}` },
		],
	};
}

function safeCancellationDetailsBlock(
	cancellationDetails: CancellationDetails | null,
): unknown {
	try {
		return cancellationDetailsBlock(cancellationDetails);
	} catch (error) {
		console.error(
			"[stripe/notify-slack] Failed to format cancellation details:",
			error,
		);
		return cancellationDetailsBlock(null);
	}
}

/**
 * Consistent 2-column field grid used by every event formatter.
 * Row 1: Organization | Email
 * Row 2: Plan         | Billing
 * Row 3: Seats        | Price
 * Row 4: Discount     | Total
 */
function standardFields(enriched: EnrichedSubscription): unknown {
	return {
		type: "section",
		fields: [
			{ type: "mrkdwn", text: `*Organization:*\n${enriched.organizationName}` },
			{ type: "mrkdwn", text: `*Email:*\n${enriched.customerEmail ?? "N/A"}` },
			{ type: "mrkdwn", text: `*Plan:*\n${enriched.planName}` },
			{ type: "mrkdwn", text: `*Billing:*\n${enriched.interval}` },
			{ type: "mrkdwn", text: `*Seats:*\n${enriched.seatCount}` },
			{ type: "mrkdwn", text: priceField(enriched) },
			{ type: "mrkdwn", text: discountField(enriched) },
			{ type: "mrkdwn", text: totalField(enriched) },
		],
	};
}

const acquisitionSourceLabels: Record<string, string> = {
	chatgpt: "ChatGPT",
	other_ai_assistant: "Other AI assistant",
	x_twitter: "X / Twitter",
	youtube: "YouTube",
	product_hunt: "Product Hunt",
	hacker_news: "Hacker News",
	github: "GitHub",
};

function acquisitionSourceLabel(source: string): string {
	const fallback = source.split("_").filter(Boolean).join(" ");
	return (
		acquisitionSourceLabels[source] ??
		`${fallback.charAt(0).toUpperCase()}${fallback.slice(1)}`
	);
}

const sourceLabels: Array<[RegExp, string]> = [
	[/(^|\.)gemini\.google\.com$/, "Gemini"],
	[/(^|\.)google\.[a-z.]+$/, "Google search"],
	[/(^|\.)bing\.com$/, "Bing search"],
	[/(^|\.)duckduckgo\.com$/, "DuckDuckGo search"],
	[/^search\.brave\.com$/, "Brave search"],
	[/(^|\.)ecosia\.org$/, "Ecosia search"],
	[/(^|\.)(chatgpt\.com|openai\.com)$/, "ChatGPT"],
	[/(^|\.)claude\.ai$/, "Claude"],
	[/(^|\.)perplexity\.ai$/, "Perplexity"],
	[/(^|\.)github\.com$/, "GitHub"],
	[/^bookface\.ycombinator\.com$/, "YC Bookface"],
	[/^news\.ycombinator\.com$/, "Hacker News"],
	[/(^|\.)(reddit\.com|redd\.it)$/, "Reddit"],
	[/^(t\.co|(www\.)?(x|twitter)\.com)$/, "X"],
	[/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
	[/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"],
	[/(^|\.)producthunt\.com$/, "Product Hunt"],
];

const ownSites = /(^|\.)(paradev\.com|superset\.sh)$/;
const ownAppSites = /^app\.(paradev\.com|superset\.sh)$/;

function sourceLabel(source: string): string {
	const host = source.toLowerCase();
	const known = sourceLabels.find(([pattern]) => pattern.test(host));
	return known ? known[1] : host.replace(/^www\./, "");
}

function nonEmptyString(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseUrl(value: string | null): URL | null {
	if (!value) return null;
	try {
		return new URL(value);
	} catch {
		return null;
	}
}

function firstTouchSource(properties: Record<string, unknown>): string | null {
	const landing = parseUrl(nonEmptyString(properties.$initial_current_url));
	const landedOnOurSite =
		landing !== null &&
		ownSites.test(landing.hostname) &&
		!ownAppSites.test(landing.hostname);
	const landingPage =
		landedOnOurSite && landing.pathname.replace(/\/$/, "")
			? ` → ${landing.hostname}${landing.pathname.replace(/\/$/, "")}`
			: "";

	const utmSource = nonEmptyString(properties.$initial_utm_source);
	if (utmSource) {
		const detail = [
			nonEmptyString(properties.$initial_utm_medium),
			nonEmptyString(properties.$initial_utm_campaign),
		]
			.filter(Boolean)
			.join(", ");
		return `${sourceLabel(utmSource)}${detail ? ` (${detail})` : ""}${landingPage}`;
	}

	if (!landedOnOurSite) return null;

	if (
		nonEmptyString(properties.$initial_gclid) ||
		nonEmptyString(properties.$initial_gad_source)
	) {
		return `Google ad${landingPage}`;
	}

	const referrer = nonEmptyString(properties.$initial_referring_domain);
	if (!referrer || referrer === "$direct" || ownSites.test(referrer)) {
		return `Direct${landingPage}`;
	}
	return `${sourceLabel(referrer)}${landingPage}`;
}

export function firstSourceFromPersonProperties(
	properties: Record<string, unknown> | null,
): string {
	if (!properties) return "Unknown (no analytics profile)";

	const firstTouch =
		firstTouchSource(properties) ?? "Unknown (first seen in the app)";
	const selfReported = nonEmptyString(properties.acquisition_source);
	return selfReported
		? `${firstTouch} · said: ${acquisitionSourceLabel(selfReported)}`
		: firstTouch;
}

const dayMs = 24 * 60 * 60 * 1000;

function signedUpText(profile: SubscriberProfile): string {
	if (!profile.signedUpAt) return "Unknown";

	const date = `<!date^${Math.floor(profile.signedUpAt.getTime() / 1000)}^{date_short}|${profile.signedUpAt.toISOString().slice(0, 10)}>`;
	const days = Math.floor(
		(profile.subscribedAt.getTime() - profile.signedUpAt.getTime()) / dayMs,
	);
	if (days < 1) return `${date} · subscribed within a day`;
	return `${date} · subscribed ${days} ${days === 1 ? "day" : "days"} later`;
}

function firstSourceField(source: string): string {
	const maxFieldLength = 2000;
	let text = "*First source:*\n";
	for (const character of source) {
		const escaped = escapeSlackMrkdwn(character);
		if (text.length + escaped.length > maxFieldLength - 1) return `${text}…`;
		text += escaped;
	}
	return text;
}

/**
 * Row 1: Organization | Email
 * Row 2: Plan         | Total
 * Row 3: First source | Signed up
 * Row 4: Price        | Discount
 */
function subscriberFields(
	enriched: EnrichedSubscription,
	profile: SubscriberProfile,
): unknown {
	const seats = `${enriched.seatCount} ${enriched.seatCount === 1 ? "seat" : "seats"}`;
	return {
		type: "section",
		fields: [
			{ type: "mrkdwn", text: `*Organization:*\n${enriched.organizationName}` },
			{ type: "mrkdwn", text: `*Email:*\n${enriched.customerEmail ?? "N/A"}` },
			{
				type: "mrkdwn",
				text: `*Plan:*\n${enriched.planName} · ${enriched.interval} · ${seats}`,
			},
			{ type: "mrkdwn", text: totalField(enriched) },
			{ type: "mrkdwn", text: firstSourceField(profile.firstSource) },
			{ type: "mrkdwn", text: `*Signed up:*\n${signedUpText(profile)}` },
			{ type: "mrkdwn", text: priceField(enriched) },
			{ type: "mrkdwn", text: discountField(enriched) },
		],
	};
}

// --- Formatters ---

export function formatSubscriptionStarted(
	enriched: EnrichedSubscription,
	profile: SubscriberProfile,
): unknown[] {
	return [
		{
			type: "header",
			text: {
				type: "plain_text",
				text: "New Subscription Started",
				emoji: true,
			},
		},
		subscriberFields(enriched, profile),
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}

export function formatSubscriptionCancelled(
	enriched: EnrichedSubscription,
	profile: SubscriberProfile,
): unknown[] {
	const endsAtStr = enriched.accessEndsAt
		? enriched.accessEndsAt.toLocaleDateString("en-US", {
				month: "short",
				day: "numeric",
				year: "numeric",
			})
		: "N/A";
	return [
		{
			type: "header",
			text: { type: "plain_text", text: "Subscription Cancelled", emoji: true },
		},
		subscriberFields(enriched, profile),
		{
			type: "section",
			text: { type: "mrkdwn", text: `*Access ends:*\n${endsAtStr}` },
		},
		safeCancellationDetailsBlock(enriched.cancellationDetails),
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}

export function formatSeatAdded(
	enriched: EnrichedSubscription,
	memberName: string,
	previousSeats: number,
	newSeats: number,
): unknown[] {
	return [
		{
			type: "header",
			text: { type: "plain_text", text: "Seat Added", emoji: true },
		},
		standardFields(enriched),
		{
			type: "section",
			fields: [
				{ type: "mrkdwn", text: `*Member:*\n${memberName}` },
				{ type: "mrkdwn", text: `*Seats:*\n${previousSeats} -> ${newSeats}` },
			],
		},
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}

export function formatSeatRemoved(
	enriched: EnrichedSubscription,
	memberName: string,
	previousSeats: number,
	newSeats: number,
): unknown[] {
	return [
		{
			type: "header",
			text: { type: "plain_text", text: "Seat Removed", emoji: true },
		},
		standardFields(enriched),
		{
			type: "section",
			fields: [
				{ type: "mrkdwn", text: `*Member:*\n${memberName}` },
				{ type: "mrkdwn", text: `*Seats:*\n${previousSeats} -> ${newSeats}` },
			],
		},
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}

export function formatPaymentFailed(
	enriched: EnrichedSubscription,
	amountCents: number,
): unknown[] {
	return [
		{
			type: "header",
			text: { type: "plain_text", text: "Payment Failed", emoji: true },
		},
		standardFields(enriched),
		{
			type: "section",
			text: {
				type: "mrkdwn",
				text: `*Amount due:*\n${formatPrice(amountCents)}`,
			},
		},
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}

export function formatPaymentSucceeded(
	enriched: EnrichedSubscription,
	amountCents: number,
	periodStart: number,
	periodEnd: number,
): unknown[] {
	const startStr = new Date(periodStart * 1000).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const endStr = new Date(periodEnd * 1000).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	return [
		{
			type: "header",
			text: { type: "plain_text", text: "Payment Succeeded", emoji: true },
		},
		standardFields(enriched),
		{
			type: "section",
			fields: [
				{ type: "mrkdwn", text: `*Amount paid:*\n${formatPrice(amountCents)}` },
				{ type: "mrkdwn", text: `*Period:*\n${startStr} - ${endStr}` },
			],
		},
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}

export interface PreviousPlan {
	planName: string | null;
	pricePerSeatCents: number;
	interval: "monthly" | "yearly";
	seatCount: number;
}

/** One plan family of the lineup. The lineup lists the lowest tier first. */
export interface PlanLineupEntry {
	family: string;
	name: string;
}

export type PlanChangeKind =
	| "upgrade"
	| "downgrade"
	| "interval"
	| "seats"
	| "other";

function lineupRank(
	lineup: PlanLineupEntry[],
	planName: string | null,
): number | null {
	if (!planName) return null;
	const name = planName.toLowerCase();
	let best: number | null = null;
	let bestLength = 0;
	for (const [rank, entry] of lineup.entries()) {
		for (const candidate of [entry.family, entry.name]) {
			const key = candidate.toLowerCase();
			const matches = name === key || name.startsWith(`${key} `);
			if (matches && key.length > bestLength) {
				best = rank;
				bestLength = key.length;
			}
		}
	}
	return best;
}

function previousPlanName(
	previous: PreviousPlan,
	lineup: PlanLineupEntry[],
): string {
	const rank = lineupRank(lineup, previous.planName);
	return (
		(rank === null ? null : lineup[rank]?.name) ??
		previous.planName ??
		"Unknown"
	);
}

export function classifyPlanChange(
	enriched: EnrichedSubscription,
	previous: PreviousPlan,
	lineup: PlanLineupEntry[],
): PlanChangeKind {
	const before = lineupRank(lineup, previous.planName);
	const after = lineupRank(lineup, enriched.planName);
	if (before === null || after === null) {
		const sameName =
			previous.planName?.toLowerCase() === enriched.planName.toLowerCase();
		if (!sameName) return "other";
	} else if (after !== before) {
		return after > before ? "upgrade" : "downgrade";
	}
	if (previous.interval !== enriched.interval) return "interval";
	const samePrice = previous.pricePerSeatCents === enriched.pricePerSeatCents;
	if (samePrice && previous.seatCount !== enriched.seatCount) return "seats";
	return "other";
}

function planChangeHeader(
	kind: PlanChangeKind,
	enriched: EnrichedSubscription,
	previous: PreviousPlan | null,
): string {
	if (kind === "upgrade") return "Plan Upgraded :arrow_up:";
	if (kind === "downgrade") return "Plan Downgraded :arrow_down:";
	if (kind === "interval" && previous) {
		return `Billing Interval Changed: ${previous.interval} -> ${enriched.interval}`;
	}
	if (kind === "seats") return "Seats Changed";
	return "Plan Changed";
}

function changedFieldsBlock(
	enriched: EnrichedSubscription,
	previous: PreviousPlan,
	lineup: PlanLineupEntry[],
): unknown[] {
	const previousName = previousPlanName(previous, lineup);
	const previousPrice = `${formatPrice(previous.pricePerSeatCents)}/seat/${intervalLabel(previous.interval)}`;
	const currentPrice = `${formatPrice(enriched.pricePerSeatCents)}/seat/${intervalLabel(enriched.interval)}`;
	const rows: [label: string, before: string, after: string][] = [
		["Plan", previousName, enriched.planName],
		["Price", previousPrice, currentPrice],
		["Interval", previous.interval, enriched.interval],
		["Seats", String(previous.seatCount), String(enriched.seatCount)],
	];
	const fields = rows
		.filter(([, before, after]) => before !== after)
		.map(([label, before, after]) => ({
			type: "mrkdwn",
			text: `*${label}:*\n${before} -> ${after}`,
		}));
	return fields.length > 0 ? [{ type: "section", fields }] : [];
}

export function formatPlanChanged(
	enriched: EnrichedSubscription,
	previous: PreviousPlan | null,
	previousInterval?: string,
	lineup: PlanLineupEntry[] = [],
): unknown[] {
	const kind = previous
		? classifyPlanChange(enriched, previous, lineup)
		: "other";
	return [
		{
			type: "header",
			text: {
				type: "plain_text",
				text: planChangeHeader(kind, enriched, previous),
				emoji: true,
			},
		},
		standardFields(enriched),
		...(previous
			? changedFieldsBlock(enriched, previous, lineup)
			: previousInterval && previousInterval !== enriched.interval
				? [
						{
							type: "section",
							text: {
								type: "mrkdwn",
								text: `*Interval:*\n${previousInterval} -> ${enriched.interval}`,
							},
						},
					]
				: []),
		stripeDashboardButtons(
			enriched.stripeCustomerId,
			enriched.stripeSubscriptionId,
		),
	];
}
