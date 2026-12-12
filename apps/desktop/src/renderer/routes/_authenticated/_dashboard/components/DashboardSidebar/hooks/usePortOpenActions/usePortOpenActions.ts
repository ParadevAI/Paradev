import { useNavigate } from "@tanstack/react-router";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import {
	DEFAULT_V2_USER_PREFERENCES,
	V2_USER_PREFERENCES_ID,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import type { PortForward } from "shared/types";
import { usePortForward } from "../../providers/PortForwardsProvider";
import type { DashboardSidebarPort } from "../useDashboardSidebarPortsData";

type OpenablePort = Pick<
	DashboardSidebarPort,
	"port" | "hostType" | "workspaceId" | "terminalId"
>;

/**
 * Where this machine reaches the port, or null when it can't: a remote port
 * opens like a local one only once the main process forwards it, and the
 * local port number may differ from the remote one.
 */
export function getPortBrowserUrl(
	port: Pick<DashboardSidebarPort, "port" | "hostType">,
	forward:
		| (Pick<PortForward, "status"> & Partial<Pick<PortForward, "localPort">>)
		| null,
): string | null {
	const localPort =
		forward?.localPort ??
		(forward?.status.state === "active" ? forward.status.localPort : null);
	if (port.hostType !== "local-device" && localPort === null) return null;
	return `http://localhost:${localPort ?? port.port}`;
}

/**
 * Opens a port the way a plain click does: in the browser configured under
 * Settings → Links → Ports, or, for a remote port that isn't forwarded, by
 * jumping to the terminal that serves it.
 */
export function usePortOpener() {
	const navigate = useNavigate();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const collections = useCollections();

	const openExternal = (url: string) => {
		if (!openUrl.isPending) openUrl.mutate(url);
	};

	const openPortUrl = (workspaceId: string, url: string) => {
		const { portOpenAction } =
			collections.userPreferences.get(V2_USER_PREFERENCES_ID) ??
			DEFAULT_V2_USER_PREFERENCES;
		if (portOpenAction === "external") {
			openExternal(url);
			return;
		}
		void navigateToWorkspace(workspaceId, navigate, {
			search: {
				openUrl: url,
				openUrlTarget: portOpenAction === "newTab" ? "new-tab" : "current-tab",
				openUrlRequestId: crypto.randomUUID(),
			},
		});
	};

	const openPort = (
		port: OpenablePort,
		forward:
			| (Pick<PortForward, "status"> & Partial<Pick<PortForward, "localPort">>)
			| null,
	) => {
		const url = getPortBrowserUrl(port, forward);
		if (url === null) {
			void navigateToWorkspace(port.workspaceId, navigate, {
				search: {
					terminalId: port.terminalId,
					focusRequestId: crypto.randomUUID(),
				},
			});
			return;
		}
		openPortUrl(port.workspaceId, url);
	};

	return { openPort, openPortUrl, openExternal };
}

export function usePortOpenActions(port: DashboardSidebarPort) {
	const forward = usePortForward(port);
	const { openPort, openExternal } = usePortOpener();
	const browserUrl = getPortBrowserUrl(port, forward);

	return {
		canOpenInBrowser: browserUrl !== null,
		portUrl: browserUrl ?? `http://localhost:${port.port}`,
		openExternal: () => {
			if (browserUrl !== null) openExternal(browserUrl);
		},
		openPrimary: () => openPort(port, forward),
	};
}
