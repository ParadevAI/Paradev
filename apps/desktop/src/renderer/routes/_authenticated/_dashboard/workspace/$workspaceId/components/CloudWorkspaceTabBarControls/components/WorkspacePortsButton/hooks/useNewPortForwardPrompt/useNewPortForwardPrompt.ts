import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useEffect, useRef } from "react";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { usePortOpener } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/usePortOpenActions";
import {
	usePortForwardGetter,
	usePortForwardLookup,
	usePortForwardsLoaded,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/providers/PortForwardsProvider";
import { useForwardCloudPort } from "renderer/routes/_authenticated/_dashboard/hooks/useForwardCloudPort";
import { type PortForward, portForwardId } from "shared/types";
import { selectPortsToPrompt } from "./utils/selectPortsToPrompt";

// Per app session: leaving and opening the workspace again must not repeat the offer.
const offeredPortIds = new Set<string>();
const PROMPT_DURATION_MS = 30_000;

type ToastId = string | number;

function idOf(port: DashboardSidebarPort): string {
	return portForwardId({
		hostUrl: port.hostUrl,
		workspaceId: port.workspaceId,
		remotePort: port.port,
	});
}

export function useNewPortForwardPrompt({
	workspaceId,
	ports,
	showPorts,
}: {
	workspaceId: string;
	ports: DashboardSidebarPort[];
	showPorts: () => void;
}) {
	const { t } = useLingui();
	const loaded = usePortForwardsLoaded();
	const findForward = usePortForwardLookup();
	const getForward = usePortForwardGetter();
	const { forwardPort } = useForwardCloudPort();
	const { openPort } = usePortOpener();
	const promptByPortId = useRef(new Map<string, ToastId>());

	// biome-ignore lint/correctness/useExhaustiveDependencies: the prompts say "this cloud workspace", so a workspace change must dismiss them.
	useEffect(() => {
		const prompts = promptByPortId.current;
		return () => {
			for (const toastId of new Set(prompts.values())) toast.dismiss(toastId);
			prompts.clear();
		};
	}, [workspaceId]);

	useEffect(() => {
		const prompts = promptByPortId.current;
		const forgetPrompt = (toastId: ToastId) => {
			for (const [portId, id] of prompts) {
				if (id === toastId) prompts.delete(portId);
			}
		};
		const livePortIds = new Set(ports.map(idOf));
		for (const [portId, toastId] of prompts) {
			if (livePortIds.has(portId)) continue;
			for (const [sharedPortId, sharedToastId] of prompts) {
				if (sharedToastId === toastId && livePortIds.has(sharedPortId)) {
					offeredPortIds.delete(sharedPortId);
				}
			}
			toast.dismiss(toastId);
			forgetPrompt(toastId);
		}

		if (!loaded) return;
		const showForwarded = (
			port: DashboardSidebarPort,
			forward: PortForward,
		) => {
			const { localPort, status } = forward;
			const portNumber = port.port;
			if (localPort === null) {
				toast.error(t({ message: `Couldn't forward port ${portNumber}` }), {
					description: status.state === "error" ? status.message : undefined,
				});
				return;
			}
			const show = status.state === "error" ? toast.warning : toast.success;
			show(t({ message: `Port ${portNumber} is on localhost:${localPort}` }), {
				description: status.state === "error" ? status.message : undefined,
				duration: PROMPT_DURATION_MS,
				action: {
					label: t({ message: "Open" }),
					onClick: () => openPort(port, getForward(forward.id)),
				},
			});
		};
		const newPorts = selectPortsToPrompt({
			ports,
			offered: offeredPortIds,
			findForward,
		});
		const [first] = newPorts;
		if (!first) return;
		const remember = (toastId: ToastId) => {
			for (const port of newPorts) prompts.set(idOf(port), toastId);
		};
		if (newPorts.length > 1) {
			remember(
				toast(
					t({
						message: plural(newPorts.length, {
							one: "# port is running in this cloud workspace",
							other: "# ports are running in this cloud workspace",
						}),
					}),
					{
						description: t({
							message: "Choose which ones to forward to this computer.",
						}),
						duration: PROMPT_DURATION_MS,
						action: {
							label: t({ message: "Show ports" }),
							onClick: showPorts,
						},
						onDismiss: (closedToast) => forgetPrompt(closedToast.id),
						onAutoClose: (closedToast) => forgetPrompt(closedToast.id),
					},
				),
			);
			return;
		}
		const portNumber = first.port;
		remember(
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
							forwardPort(first, (forward) => showForwarded(first, forward)),
					},
					onDismiss: (closedToast) => forgetPrompt(closedToast.id),
					onAutoClose: (closedToast) => forgetPrompt(closedToast.id),
				},
			),
		);
	});
}
