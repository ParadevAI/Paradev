import { useLingui } from "@lingui/react/macro";
import { Text } from "@/components/ui/text";
import type { HostPresenceStatus } from "@/hooks/useHostsPresence";
import { useTheme } from "@/hooks/useTheme";
import { HostStatusDot } from "@/screens/(authenticated)/components/HostStatusDot";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { hostStatusLabel } from "./utils/hostStatusLabel";

export function HostRow({
	name,
	isOnline,
	presenceStatus,
	isLast,
}: {
	name: string;
	isOnline: boolean;
	presenceStatus: HostPresenceStatus;
	isLast: boolean;
}) {
	const { i18n } = useLingui();
	const theme = useTheme();
	return (
		<ListRow
			icon={<HostStatusDot isOnline={isOnline} />}
			label={name}
			trailing={
				<Text className="text-sm" style={{ color: theme.mutedForeground }}>
					{i18n._(hostStatusLabel(isOnline, presenceStatus))}
				</Text>
			}
			isLast={isLast}
		/>
	);
}
