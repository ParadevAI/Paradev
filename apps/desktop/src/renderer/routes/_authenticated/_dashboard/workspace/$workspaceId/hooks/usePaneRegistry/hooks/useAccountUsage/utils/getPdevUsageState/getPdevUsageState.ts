import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";

export function getPdevUsageState({
	account,
	loading,
	failed,
}: {
	account: PdevUsageAccount | undefined;
	loading: boolean;
	failed: boolean;
}) {
	const tightest = account?.windows.reduce<
		PdevUsageAccount["windows"][number] | undefined
	>((a, b) => (!a || b.usedPercent > a.usedPercent ? b : a), undefined);
	const state: "loading" | "unavailable" | "stale" | "ready" = loading
		? "loading"
		: !tightest
			? "unavailable"
			: failed
				? "stale"
				: "ready";
	return { account, tightest, state };
}
