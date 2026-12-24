import { usePluginPermissionFailuresOf } from "../../../../../../providers/PluginPermissionFailuresProvider";
import { PluginConnectCard } from "../../../../../PluginConnectCard";
import { RailStep } from "../../../RailStep";

export function PluginPermissionCards({ itemId }: { itemId: string }) {
	const failures = usePluginPermissionFailuresOf(itemId);
	return failures?.map((failure) => (
		<RailStep
			key={`${failure.server}|${failure.connectionId}|${failure.grantedAt}`}
		>
			<PluginConnectCard
				call={{ server: failure.server, request: null, permission: failure }}
				fallback={null}
			/>
		</RailStep>
	));
}
