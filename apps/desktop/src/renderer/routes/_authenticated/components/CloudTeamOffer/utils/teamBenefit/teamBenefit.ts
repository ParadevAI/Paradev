import type { PlanFamily } from "@superset/shared/billing";
import type { RouterOutputs } from "@superset/trpc";

type Plan = Pick<
	RouterOutputs["billing"]["activePlan"],
	"planTier" | "billingProvider" | "status" | "cancelAt" | "scheduledPlanId"
>;

export function canCompareTeam(role: string | null, plan: Plan | undefined) {
	return (
		role === "owner" &&
		plan?.billingProvider === "autumn" &&
		plan.planTier === "pro" &&
		(plan.status === "active" || plan.status === "trialing") &&
		!plan.cancelAt &&
		!plan.scheduledPlanId
	);
}

const CLOUD_USAGE_THRESHOLD = 0.8;

export type TeamBenefit =
	| { kind: "new_workspace" }
	| { kind: "usage"; fraction: number; gbHours: number }
	| { kind: "environments"; count: number; perSeat?: boolean };

interface CloudUsage {
	includedGbMinutes: number | null;
	usedGbMinutes: number;
}

export function teamBenefit({
	team,
	targetSeats,
	usedEnvironments,
	usage,
}: {
	team: Pick<
		PlanFamily,
		"environments" | "environmentsPerSeat" | "advertisedGbHoursPerSeat"
	>;
	targetSeats?: number;
	usedEnvironments?: number;
	usage?: CloudUsage | null;
}): TeamBenefit | null {
	if (usedEnvironments !== undefined) {
		if (team.environmentsPerSeat) {
			const count = team.environmentsPerSeat;
			return targetSeats && count * targetSeats > usedEnvironments
				? { kind: "environments", count, perSeat: true }
				: null;
		}
		return team.environments && team.environments > usedEnvironments
			? { kind: "environments", count: team.environments }
			: null;
	}
	const discover = { kind: "new_workspace" } as const;
	const gbHours = team.advertisedGbHoursPerSeat;
	const included = usage?.includedGbMinutes;
	if (!targetSeats || !usage || !included || included <= 0 || !gbHours)
		return discover;
	const fraction = usage.usedGbMinutes / included;
	if (
		fraction < CLOUD_USAGE_THRESHOLD ||
		gbHours * 60 * targetSeats <= included
	)
		return discover;
	return { kind: "usage", fraction, gbHours };
}
