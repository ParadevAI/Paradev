import {
	type AutumnCatalogPlan,
	type AutumnProcessors,
	type AutumnRestPlan,
	BOX_GB_MINUTES_FEATURE_ID,
	catalogPlansFrom,
	fromAutumnRest,
	isSelfServeAutumnPlan,
	lineupRatePerGbHour,
	planCatalogFromAutumn,
	seatLicensePlan,
	seatPriceOf,
} from "@superset/shared/billing";
import { autumnRest } from "../../../autumn";
import { LEGACY_CLIENT_PLAN_IDS } from "../legacy/plan-ids";
import { billingRedis } from "./redis";

const MEMORY_TTL_MS = 60_000;
const SHARED_TTL_SECONDS = 5 * 60;
const LAST_KNOWN_TTL_SECONDS = 30 * 24 * 60 * 60;
const SHARED_KEY = "billing:catalog:v3";
const LAST_KNOWN_KEY = "billing:catalog:v3:last";

export interface BillingCatalog {
	plans: AutumnCatalogPlan[];
	/** The Stripe product Autumn bills bought GB-minutes on, when known. */
	creditProductId: string | null;
}

let memory: { catalog: BillingCatalog; expiresAt: number } | null = null;

async function readShared(key: string): Promise<BillingCatalog | null> {
	try {
		return await billingRedis.get<BillingCatalog>(key);
	} catch (error) {
		console.error("[billing/catalog] cache read failed", error);
		return null;
	}
}

async function fetchCreditProductId(): Promise<string | null> {
	try {
		const feature = await autumnRest<{ processors?: AutumnProcessors | null }>(
			"features.get",
			{ feature_id: BOX_GB_MINUTES_FEATURE_ID },
		);
		return feature.processors?.stripe?.product_id ?? null;
	} catch (error) {
		console.error("[billing/catalog] credit product read failed", error);
		return null;
	}
}

async function fetchCatalog(): Promise<BillingCatalog> {
	const [{ list }, creditProductId] = await Promise.all([
		autumnRest<{ list: AutumnRestPlan[] }>("plans.list", {}),
		fetchCreditProductId(),
	]);
	return {
		plans: catalogPlansFrom(list.map(fromAutumnRest), LEGACY_CLIENT_PLAN_IDS),
		creditProductId,
	};
}

/**
 * The self-serve plans with their seat licenses and the retired plans
 * organizations still hold, served from the last good copy when Autumn fails.
 */
export async function billingCatalog(): Promise<BillingCatalog> {
	if (memory && memory.expiresAt > Date.now()) return memory.catalog;
	const shared = await readShared(SHARED_KEY);
	if (shared) {
		memory = { catalog: shared, expiresAt: Date.now() + MEMORY_TTL_MS };
		return shared;
	}
	try {
		const catalog = await fetchCatalog();
		memory = { catalog, expiresAt: Date.now() + MEMORY_TTL_MS };
		await billingRedis
			.pipeline()
			.set(SHARED_KEY, catalog, { ex: SHARED_TTL_SECONDS })
			.set(LAST_KNOWN_KEY, catalog, { ex: LAST_KNOWN_TTL_SECONDS })
			.exec()
			.catch((error) =>
				console.error("[billing/catalog] cache write failed", error),
			);
		return catalog;
	} catch (error) {
		const lastKnown = await readShared(LAST_KNOWN_KEY);
		if (!lastKnown) throw error;
		console.error(
			"[billing/catalog] Autumn unavailable; serving last known catalog",
			error,
		);
		return lastKnown;
	}
}

export async function catalogAutumnPlans(): Promise<AutumnCatalogPlan[]> {
	return (await billingCatalog()).plans;
}

/** The price per GB-hour for an organization with no plan of its own. */
export async function listRatePerGbHour(): Promise<number | null> {
	return lineupRatePerGbHour(planCatalogFromAutumn(await catalogAutumnPlans()));
}

export async function isSelfServePlan(planId: string): Promise<boolean> {
	return (await catalogAutumnPlans()).some(
		(plan) => plan.id === planId && isSelfServeAutumnPlan(plan),
	);
}

/** The seat license a plan sells, or null when its seats are a feature quantity. */
export async function seatLicenseFor(
	planId: string,
): Promise<AutumnCatalogPlan | null> {
	const plans = await catalogAutumnPlans();
	const plan = plans.find((candidate) => candidate.id === planId);
	return plan ? seatLicensePlan(plan, plans) : null;
}

/** How often a plan bills its seats, whether they are licenses or a feature quantity. */
export async function seatIntervalFor(planId: string): Promise<string | null> {
	const plans = await catalogAutumnPlans();
	const plan = plans.find((candidate) => candidate.id === planId);
	return (plan && seatPriceOf(plan, plans)?.interval) ?? null;
}
