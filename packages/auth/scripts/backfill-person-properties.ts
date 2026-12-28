import { env } from "../src/env";
import { posthog } from "../src/lib/analytics";
import { organizationPlanTier } from "../src/lib/billing/plan-tier";
import {
	readPersonTargets,
	sendPersonProperties,
} from "../src/lib/person-properties";

const TIER_READS_AT_ONCE = 8;

function flag(name: string): string | undefined {
	const prefix = `--${name}=`;
	return process.argv
		.find((arg) => arg.startsWith(prefix))
		?.slice(prefix.length);
}

const apply = process.argv.includes("--apply");
const batchSize = Number(flag("batch-size") ?? 500);
if (!Number.isInteger(batchSize) || batchSize < 1) {
	throw new Error(
		`--batch-size must be a positive integer, got ${flag("batch-size")}`,
	);
}
const onlyUserIds = flag("user")
	?.split(",")
	.map((id) => id.trim())
	.filter(Boolean);

let tierReadsRunning = 0;
const tierReadsWaiting: Array<() => void> = [];
async function limitedPlanTier(organizationId: string): Promise<string> {
	if (tierReadsRunning >= TIER_READS_AT_ONCE) {
		await new Promise<void>((resolve) => tierReadsWaiting.push(resolve));
	}
	tierReadsRunning += 1;
	try {
		return await organizationPlanTier(organizationId);
	} finally {
		tierReadsRunning -= 1;
		tierReadsWaiting.shift()?.();
	}
}

const tierCache = new Map<string, Promise<string>>();
function cachedPlanTier(organizationId: string): Promise<string> {
	let tier = tierCache.get(organizationId);
	if (!tier) {
		tier = limitedPlanTier(organizationId);
		tierCache.set(organizationId, tier);
	}
	return tier;
}

async function readBatch(afterUserId: string | undefined) {
	if (!onlyUserIds) return readPersonTargets({ afterUserId, limit: batchSize });
	if (afterUserId) return [];
	const batches = await Promise.all(
		onlyUserIds.map((userId) => readPersonTargets({ userId })),
	);
	return batches.flat();
}

console.info(
	`[person-properties-backfill] ${apply ? "APPLY" : "dry run"}${onlyUserIds ? ` for ${onlyUserIds.length} users` : ""}: database ${new URL(process.env.DATABASE_URL ?? "").host}, PostHog ${env.NEXT_PUBLIC_POSTHOG_HOST} key ${env.NEXT_PUBLIC_POSTHOG_KEY.slice(0, 8)}…`,
);

const counts = { users: 0, onboarded: 0, noTier: 0 };
const tiers = new Map<string, number>();
let afterUserId: string | undefined;

for (;;) {
	const targets = await readBatch(afterUserId);
	if (targets.length === 0) break;
	const messages = await sendPersonProperties(targets, {
		planTier: cachedPlanTier,
		capture: (message) => {
			if (apply) posthog.capture(message);
		},
	});
	if (apply) await posthog.flush();

	counts.users += targets.length;
	for (const { properties } of messages) {
		const { onboarded, plan_tier: tier } = properties.$set;
		if (onboarded) counts.onboarded += 1;
		if (tier) tiers.set(tier, (tiers.get(tier) ?? 0) + 1);
		else counts.noTier += 1;
	}
	afterUserId = targets.at(-1)?.userId;
	console.info(`[person-properties-backfill] read ${counts.users} users`);
}

await posthog.shutdown();

console.info(
	`[person-properties-backfill] ${apply ? "sent" : "would send"} $set to ${counts.users} users: onboarded=true ${counts.onboarded}, onboarded=false ${counts.users - counts.onboarded}, plan_tier ${JSON.stringify(Object.fromEntries(tiers))}, no plan_tier (tier read failed) ${counts.noTier}, organizations read ${tierCache.size}`,
);
