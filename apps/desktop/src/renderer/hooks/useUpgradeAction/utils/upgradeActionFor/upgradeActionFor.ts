import type { PlanFamily } from "@superset/shared/billing";

export type UpgradeAction =
	| { kind: "upgrade"; planName: string | null }
	| { kind: "manage" }
	| { kind: "contact" }
	| { kind: "ask-owner" };

interface UpgradePosition {
	tier: string | null;
	catalog: Pick<PlanFamily, "family" | "name">[] | undefined;
	isOwner: boolean;
	/** The plan already ends or changes on a set date, so undoing that comes first. */
	isPlanEnding: boolean;
}

/** What someone at a plan limit can do about it. Only owners can change the plan. */
export function upgradeActionFor({
	tier,
	catalog,
	isOwner,
	isPlanEnding,
}: UpgradePosition): UpgradeAction {
	if (!isOwner) return { kind: "ask-owner" };
	if (isPlanEnding) return { kind: "manage" };
	if (tier === "enterprise") return { kind: "contact" };
	const current = catalog?.findIndex((family) => family.family === tier) ?? -1;
	if (tier !== "free" && current < 0)
		return { kind: "upgrade", planName: null };
	const next = catalog?.[current + 1];
	if (current >= 0 && !next) return { kind: "contact" };
	return { kind: "upgrade", planName: next?.name ?? null };
}
