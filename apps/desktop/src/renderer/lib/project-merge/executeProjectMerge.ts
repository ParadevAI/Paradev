export async function executeProjectMerge({
	verifyTargets,
	cloud,
	hosts,
	beforeCommit,
}: {
	verifyTargets: () => Promise<void>;
	cloud: (dryRun: boolean) => Promise<unknown>;
	hosts: Array<(dryRun: boolean) => Promise<unknown>>;
	beforeCommit: () => void;
}) {
	await verifyTargets();
	await cloud(true);
	for (const host of hosts) await host(true);
	beforeCommit();
	await cloud(false);
	for (const host of hosts) await host(false);
}
