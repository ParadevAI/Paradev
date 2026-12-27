import { familyForPlan } from "@superset/shared/billing";

import { useCallback } from "react";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { track } from "renderer/lib/analytics";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useOrganizationRole } from "renderer/routes/_authenticated/hooks/useOrganizationRole";
import { create } from "zustand";
import { canCompareTeam, teamBenefit } from "../../utils/teamBenefit";

const useDismissedPeriods = create<Record<string, string | null>>(() => ({}));

export function useCloudTeamOffer({
	enabled = true,
	showPlanPill = true,
	usedEnvironments,
	onCompare,
}: {
	enabled?: boolean;
	showPlanPill?: boolean;
	usedEnvironments?: number;
	onCompare?: () => void;
} = {}) {
	const { activePlan } = useCurrentPlan();
	const role = useOrganizationRole();
	const { data: catalog } = usePlanCatalog();
	const eligible = enabled && canCompareTeam(role, activePlan);
	const members = cloudTrpc.organization.listMembers.useQuery(
		{ includeDeactivated: false },
		{ enabled: eligible },
	);
	const usage = cloudTrpc.billing.cloudUsage.useQuery(undefined, {
		enabled: eligible && usedEnvironments === undefined,
	});
	const current =
		eligible && activePlan && catalog
			? familyForPlan(catalog, activePlan.autumnPlanId)?.family
			: null;
	const team =
		current?.family === "pro"
			? catalog?.find(
					(family) =>
						family.family === "team" &&
						family.displayOrder > current.displayOrder,
				)
			: null;
	const organizationId = activePlan?.organizationId;
	const period = usage.data?.resetsAt ?? null;
	const dismissed = useDismissedPeriods(
		(periods) => !!organizationId && periods[organizationId] === period,
	);
	const benefit = team
		? teamBenefit({
				team,
				targetSeats: members.isError ? undefined : members.data?.length,
				usedEnvironments,
				usage: dismissed ? undefined : usage.data,
			})
		: null;
	const source =
		usedEnvironments === undefined ? "new_workspace" : "environments";
	const kind = benefit?.kind;
	const onShown = useCallback(() => {
		if (kind) track("cloud_team_offer_shown", { source, benefit: kind });
	}, [source, kind]);
	if (!benefit || (!showPlanPill && benefit.kind === "new_workspace"))
		return null;
	return {
		benefit,
		onShown,
		onDismiss() {
			if (organizationId)
				useDismissedPeriods.setState({ [organizationId]: period });
		},
		onCompare() {
			track("cloud_team_offer_clicked", { source, benefit: benefit.kind });
			onCompare?.();
		},
	};
}
