export interface PlanSnapshot {
	plan: string;
	autumnPlanId?: string | null;
}

const sleepFor = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function waitForPlan({
	planId,
	fetchPlan,
	attempts,
	delayMs,
	sleep = sleepFor,
}: {
	planId: string;
	fetchPlan: () => Promise<PlanSnapshot | undefined>;
	attempts: number;
	delayMs: number;
	sleep?: (ms: number) => Promise<void>;
}): Promise<boolean> {
	for (let attempt = 1; attempt <= attempts; attempt++) {
		const current = await fetchPlan().catch(() => undefined);
		if (current?.autumnPlanId === planId || current?.plan === planId) {
			return true;
		}
		if (attempt < attempts) await sleep(delayMs);
	}
	return false;
}
