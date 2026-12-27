import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { useBoxPressure } from "renderer/stores/box-pressure";
import { DashboardSidebarWorkspaceHostGlyph } from "../DashboardSidebarWorkspaceHostGlyph";
import { useSandboxIsConnecting } from "./hooks/useSandboxIsConnecting";

export function DashboardSidebarOpenCloudHostGlyph({
	workspaceId,
}: {
	workspaceId: string;
}) {
	const isConnecting = useSandboxIsConnecting(workspaceId);
	const pressure = useBoxPressure(workspaceId);
	return (
		<DashboardSidebarWorkspaceHostGlyph
			hostId={CLOUD_HOST_ID}
			hostType="cloud"
			hostIsOnline={null}
			cloudState={isConnecting ? "connecting" : "on"}
			pressure={pressure?.level ?? null}
		/>
	);
}
