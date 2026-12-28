import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { waitForPlan } from "./utils/waitForPlan";

const PLAN_POLL_ATTEMPTS = 15;
const PLAN_POLL_DELAY_MS = 2000;

export function useCheckoutReturn({
	checkout,
	organization,
	plan,
}: {
	checkout?: string;
	organization?: string;
	plan?: string;
}) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const utils = cloudTrpc.useUtils();
	const activeOrgId = useActiveOrganizationId();
	const activeOrgIdRef = useRef(activeOrgId);
	useEffect(() => {
		activeOrgIdRef.current = activeOrgId;
	}, [activeOrgId]);
	const mountedRef = useRef(true);
	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	useEffect(() => {
		if (checkout !== "success" || !activeOrgId) return;
		void navigate({ to: "/settings/billing", search: {}, replace: true });

		if (organization !== activeOrgId || !plan) {
			void utils.billing.invalidate();
			return;
		}

		void waitForPlan({
			planId: plan,
			fetchPlan: () =>
				utils.billing.activePlan.fetch(undefined, { staleTime: 0 }),
			attempts: PLAN_POLL_ATTEMPTS,
			delayMs: PLAN_POLL_DELAY_MS,
		}).then((updated) => {
			void utils.cloudWorkspace.machineSizes.invalidate({
				organizationId: organization,
			});
			if (!mountedRef.current || activeOrgIdRef.current !== organization) {
				return;
			}
			void utils.billing.invalidate();
			if (updated) {
				toast.success(t({ message: "Plan updated" }), {
					id: "checkout-success",
				});
			}
		});
	}, [checkout, organization, plan, activeOrgId, navigate, utils, t]);
}
