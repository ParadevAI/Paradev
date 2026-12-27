import { LuMonitor, LuMonitorOff } from "react-icons/lu";
import { HostIcon } from "renderer/components/HostIcon";
import { useHostAppearance } from "renderer/hooks/known-hosts/useHostAppearance";

interface DashboardSidebarRemoteHostGlyphProps {
	hostId: string;
	isOffline: boolean;
}

export function DashboardSidebarRemoteHostGlyph({
	hostId,
	isOffline,
}: DashboardSidebarRemoteHostGlyphProps) {
	const appearance = useHostAppearance(hostId);
	if (!appearance?.icon && !appearance?.color) {
		return isOffline ? (
			<LuMonitorOff className="size-3" strokeWidth={2} />
		) : (
			<LuMonitor className="size-3" strokeWidth={2} />
		);
	}
	return (
		<HostIcon
			icon={appearance.icon}
			color={appearance.color}
			hostName={appearance.name}
			offline={isOffline}
			className={isOffline ? "size-3 opacity-50" : "size-3"}
		/>
	);
}
