import type { MachineSize, PlanTier } from "@superset/shared/billing";
import { AutumnError } from "autumn-js";
import { billingFromCustomer, type OrganizationBilling } from "./billing-state";
import { seatLicenseFor } from "./catalog";
import { getAutumnCustomer } from "./customer";
import { paidPlanIdFromFlags } from "./entitlements";
import type { EnvironmentLimit } from "./environment-limit";
import { billingRedis } from "./redis";
import type { SeatCaps } from "./seat-limit";

const MEMORY_TTL_MS = 10_000;
const SHARED_TTL_SECONDS = 60;
const LAST_KNOWN_TTL_SECONDS = 24 * 60 * 60;
const AUTUMN_READ_TIMEOUT_MS = 2_000;

const FREE: OrganizationBilling = {
	tier: "free",
	autumnPlanId: null,
	status: null,
	cancelAt: null,
	scheduledPlanId: null,
	scheduledAt: null,
	periodStart: null,
	periodEnd: null,
	startedAt: null,
	billingInterval: null,
	lapsed: false,
	paymentState: { kind: "ok" },
	cloudUsage: null,
	planTier: "free",
	gatedMachineSizes: [],
	environmentLimit: 0,
	seatLimit: null,
	scheduledSeatLimit: null,
};

const FAIL_OPEN: OrganizationBilling = {
	tier: "pro",
	autumnPlanId: null,
	status: "active",
	cancelAt: null,
	scheduledPlanId: null,
	scheduledAt: null,
	periodStart: null,
	periodEnd: null,
	startedAt: null,
	billingInterval: null,
	lapsed: false,
	paymentState: { kind: "ok" },
	cloudUsage: null,
	planTier: "pro",
	gatedMachineSizes: [],
	environmentLimit: null,
	seatLimit: null,
	scheduledSeatLimit: null,
};

const memory = new Map<
	string,
	{ value: OrganizationBilling; expiresAt: number }
>();

function sharedKey(organizationId: string): string {
	return `billing:org:${organizationId}`;
}

function lastKnownKey(organizationId: string): string {
	return `billing:org:${organizationId}:last`;
}

async function readShared(key: string): Promise<OrganizationBilling | null> {
	try {
		const value = await billingRedis.get<OrganizationBilling>(key);
		if (!value) return value;
		return {
			...value,
			planTier: value.planTier ?? value.tier,
			scheduledPlanId: value.scheduledPlanId ?? null,
			scheduledAt: value.scheduledAt ?? null,
			seatLimit: value.seatLimit ?? null,
			scheduledSeatLimit: value.scheduledSeatLimit ?? null,
			cloudUsage: value.cloudUsage && {
				...value.cloudUsage,
				overagePerGbHour: value.cloudUsage.overagePerGbHour ?? null,
				boughtPerGbHour: value.cloudUsage.boughtPerGbHour ?? null,
				bought: value.cloudUsage.bought ?? null,
				freeCredits: value.cloudUsage.freeCredits ?? null,
				seats: value.cloudUsage.seats ?? null,
				overageLimit: value.cloudUsage.overageLimit ?? null,
				limitReached: value.cloudUsage.limitReached ?? null,
			},
			environmentLimit:
				value.environmentLimit !== undefined
					? value.environmentLimit
					: value.tier === "free"
						? 0
						: null,
		};
	} catch (error) {
		console.error("[billing/plan-state] cache read failed", error);
		return null;
	}
}

async function fetchBilling(
	organizationId: string,
): Promise<OrganizationBilling> {
	try {
		const customer = await getAutumnCustomer(organizationId, {
			timeoutMs: AUTUMN_READ_TIMEOUT_MS,
		});
		const planId = paidPlanIdFromFlags(customer.flags);
		const license = planId
			? await seatLicenseFor(planId).catch((error) => {
					console.error("[billing/plan-state] catalog read failed", error);
					return null;
				})
			: null;
		return billingFromCustomer(
			customer,
			Date.now(),
			license?.price?.interval ?? null,
		);
	} catch (error) {
		if (error instanceof AutumnError && error.statusCode === 404) return FREE;
		throw error;
	}
}

export function outageBilling(
	lastKnown: OrganizationBilling | null,
): OrganizationBilling {
	if (!lastKnown) return FAIL_OPEN;
	return {
		...lastKnown,
		gatedMachineSizes: [],
		environmentLimit: null,
		seatLimit: null,
		scheduledSeatLimit: null,
	};
}

export async function organizationBilling(
	organizationId: string,
): Promise<OrganizationBilling> {
	const cached = memory.get(organizationId);
	if (cached && cached.expiresAt > Date.now()) return cached.value;
	const shared = await readShared(sharedKey(organizationId));
	if (shared) {
		memory.set(organizationId, {
			value: shared,
			expiresAt: Date.now() + MEMORY_TTL_MS,
		});
		return shared;
	}
	return refreshOrganizationBilling(organizationId);
}

async function fetchAndStoreBilling(
	organizationId: string,
): Promise<OrganizationBilling> {
	const value = await fetchBilling(organizationId);
	memory.set(organizationId, {
		value,
		expiresAt: Date.now() + MEMORY_TTL_MS,
	});
	await billingRedis
		.pipeline()
		.set(sharedKey(organizationId), value, { ex: SHARED_TTL_SECONDS })
		.set(lastKnownKey(organizationId), value, { ex: LAST_KNOWN_TTL_SECONDS })
		.exec()
		.catch((error) =>
			console.error("[billing/plan-state] cache write failed", error),
		);
	return value;
}

async function refreshOrganizationBilling(
	organizationId: string,
): Promise<OrganizationBilling> {
	try {
		return await fetchAndStoreBilling(organizationId);
	} catch (error) {
		const lastKnown = await readShared(lastKnownKey(organizationId));
		console.error(
			`[billing/plan-state] Autumn unavailable for ${organizationId}; serving ${lastKnown ? "last known" : "fail-open"} state`,
			error,
		);
		const fallback = outageBilling(lastKnown);
		memory.set(organizationId, {
			value: fallback,
			expiresAt: Date.now() + MEMORY_TTL_MS,
		});
		return fallback;
	}
}

export async function organizationPlanFromAutumn(
	organizationId: string,
): Promise<PlanTier> {
	return (await organizationBilling(organizationId)).tier;
}

/**
 * Null while Autumn is unavailable with no last known state, where
 * `organizationPlanFromAutumn` fails open to Pro. For bulk decisions that must
 * not readmit every organization during an outage.
 */
export async function knownOrganizationPlanFromAutumn(
	organizationId: string,
): Promise<PlanTier | null> {
	const billing = await organizationBilling(organizationId);
	return billing === FAIL_OPEN ? null : billing.tier;
}

export async function organizationGatedMachineSizesFromAutumn(
	organizationId: string,
): Promise<MachineSize[]> {
	return (await organizationBilling(organizationId)).gatedMachineSizes ?? [];
}

export async function organizationEnvironmentLimitFromAutumn(
	organizationId: string,
): Promise<EnvironmentLimit> {
	return (await organizationBilling(organizationId)).environmentLimit ?? null;
}

export interface MemberLimits extends SeatCaps {
	tier: PlanTier;
}

/**
 * Reads Autumn, not the cache: another API instance may have just scheduled a
 * plan with a lower cap. Null while Autumn is unavailable, which lifts every
 * member limit: a last-known free plan may be one the organization has left.
 */
export async function memberLimitsFromAutumn(
	organizationId: string,
): Promise<MemberLimits | null> {
	try {
		const { tier, seatLimit, scheduledSeatLimit } =
			await fetchAndStoreBilling(organizationId);
		return { tier, seatLimit, scheduledSeatLimit };
	} catch (error) {
		console.error(
			`[billing/plan-state] Autumn unavailable for ${organizationId}; member limits lifted`,
			error,
		);
		return null;
	}
}

export async function invalidateOrganizationBilling(
	organizationId: string,
): Promise<void> {
	memory.delete(organizationId);
	await billingRedis
		.del(sharedKey(organizationId))
		.catch((error) =>
			console.error("[billing/plan-state] cache invalidate failed", error),
		);
}
