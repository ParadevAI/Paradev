import type { PlanFamily } from "@superset/shared/billing";

export type UpgradeAction =
	| { kind: "upgrade"; planName: string | null; inApp: boolean }
	| { kind: "manage" }
	| { kind: "contact" }
	| { kind: "ask-owner" };

interface UpgradePosition {
	tier: string | null;
	provider: "stripe" | "autumn" | undefined;
	catalog: Pick<PlanFamily, "family" | "name">[] | undefined;
	isOwner: boolean;
	isPlanEnding: boolean;
}

export function upgradeActionFor({
	tier,
	provider,
	catalog,
	isOwner,
	isPlanEnding,
}: UpgradePosition): UpgradeAction {
	if (!isOwner) return { kind: "ask-owner" };
	if (isPlanEnding) return { kind: "manage" };
	if (tier === "enterprise") return { kind: "contact" };
	const current = catalog?.findIndex((family) => family.family === tier) ?? -1;
	const inApp = provider === "autumn" && Boolean(catalog?.length);
	if (tier !== "free" && current < 0)
		return { kind: "upgrade", planName: null, inApp };
	const next = catalog?.[current + 1];
	if (current >= 0 && !next) return { kind: "contact" };
	return { kind: "upgrade", planName: next?.name ?? null, inApp };
}
