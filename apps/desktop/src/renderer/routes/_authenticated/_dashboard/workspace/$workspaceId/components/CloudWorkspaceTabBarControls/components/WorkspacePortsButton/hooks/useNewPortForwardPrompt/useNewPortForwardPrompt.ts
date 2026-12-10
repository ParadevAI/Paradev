import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useEffect, useRef } from "react";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { usePortOpener } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/usePortOpenActions";
import {
	usePortForwardLookup,
	usePortForwardsLoaded,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/providers/PortForwardsProvider";
import { useForwardCloudPort } from "renderer/routes/_authenticated/_dashboard/hooks/useForwardCloudPort";
import type { PortForward } from "shared/types";
import { selectPortsToPrompt } from "../../utils/selectPortsToPrompt";

// Per app session: leaving and opening the workspace again must not repeat the offer.
const offeredPortIds = new Set<string>();
const PROMPT_DURATION_MS = 30_000;

export function useNewPortForwardPrompt(ports: DashboardSidebarPort[]) {
	const { t } = useLingui();
	const loaded = usePortForwardsLoaded();
	const findForward = usePortForwardLookup();
	const { forwardPort } = useForwardCloudPort();
	const { openPort } = usePortOpener();
	const findCurrentForward = useRef(findForward);
	useEffect(() => {
		findCurrentForward.current = findForward;
	});

	// No deps: the offered set makes a re-run a no-op for every port already seen.
	useEffect(() => {
		if (!loaded) return;
		const showForwarded = (
			port: DashboardSidebarPort,
			forward: PortForward,
		) => {
			const { localPort, status } = forward;
			const portNumber = port.port;
			if (localPort === null || status.state === "error") {
				toast.error(t({ message: `Couldn't forward port ${portNumber}` }), {
					description: status.state === "error" ? status.message : undefined,
				});
				return;
			}
			toast.success(
				t({ message: `Port ${portNumber} is on localhost:${localPort}` }),
				{
					duration: PROMPT_DURATION_MS,
					action: {
						label: t({ message: "Open" }),
						onClick: () => openPort(port, findCurrentForward.current(port)),
					},
				},
			);
		};
		for (const port of selectPortsToPrompt({
			ports,
			offered: offeredPortIds,
			findForward,
		})) {
			const portNumber = port.port;
			toast(
				t({ message: `Port ${portNumber} is running in this cloud workspace` }),
				{
					description: t({
						message: "Forward it to open it in a browser on this computer.",
					}),
					duration: PROMPT_DURATION_MS,
					action: {
						label: t({ context: "port forwarding", message: "Forward" }),
						onClick: () =>
							forwardPort(port, (forward) => showForwarded(port, forward)),
					},
				},
			);
		}
	});
}
