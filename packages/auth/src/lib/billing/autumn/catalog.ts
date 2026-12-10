import {
	type AutumnCatalogPlan,
	type AutumnRestPlan,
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
const SHARED_KEY = "billing:catalog:v4";
const LAST_KNOWN_KEY = "billing:catalog:v4:last";

interface BillingCatalog {
	plans: AutumnCatalogPlan[];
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

async function fetchCatalog(): Promise<BillingCatalog> {
	const { list } = await autumnRest<{ list: AutumnRestPlan[] }>(
		"plans.list",
		{},
	);
	return { plans: list.map(fromAutumnRest) };
}

/** Every Autumn plan, served from the last good copy when Autumn fails. */
async function billingCatalog(): Promise<BillingCatalog> {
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

export async function allAutumnPlans(): Promise<AutumnCatalogPlan[]> {
	return (await billingCatalog()).plans;
}

/** The self-serve plans with their seat licenses and the retired plans organizations still hold. */
export async function catalogAutumnPlans(): Promise<AutumnCatalogPlan[]> {
	return catalogPlansFrom(await allAutumnPlans(), LEGACY_CLIENT_PLAN_IDS);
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
