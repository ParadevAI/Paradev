import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { type PortForward, portForwardId } from "shared/types";

export type ForwardablePort = Pick<
	DashboardSidebarPort,
	"port" | "hostUrl" | "workspaceId"
>;

export function useForwardCloudPort() {
	const { t } = useLingui();
	const organizationId = useActiveOrganizationId();
	// Options-level onError still fires after the caller unmounts; per-call callbacks do not.
	const mutation = electronTrpc.portForwards.forward.useMutation({
		onError: (error, { remotePort: portNumber }) => {
			toast.error(t({ message: `Couldn't forward port ${portNumber}` }), {
				description: errorMessage(error),
			});
		},
	});

	const forwardPort = (
		port: ForwardablePort,
		onForwarded?: (forward: PortForward) => void,
	) => {
		const target = {
			hostUrl: port.hostUrl,
			workspaceId: port.workspaceId,
			remotePort: port.port,
		};
		const id = portForwardId(target);
		mutation
			.mutateAsync({
				...target,
				organizationId: organizationId ?? undefined,
				viaGate: true,
			})
			.then((forwards) => {
				const forward = forwards.find((f) => f.id === id);
				if (forward) onForwarded?.(forward);
			})
			.catch(() => {});
	};

	return { forwardPort, isPending: mutation.isPending };
}
