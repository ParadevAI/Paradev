import { usePluginPermissionFailuresOf } from "../../../../../../providers/PluginPermissionFailuresProvider";
import { PluginConnectPrompt } from "../../../../../PluginConnectPrompt";
import { RailStep } from "../../../RailStep";

export function PluginPermissionCards({
	itemId,
	latest,
}: {
	itemId: string;
	latest: boolean;
}) {
	const failures = usePluginPermissionFailuresOf(itemId);
	return failures?.map((failure) => (
		<RailStep
			key={`${failure.server}|${failure.connectionId}|${failure.grantedAt}`}
		>
			<PluginConnectPrompt
				call={{ server: failure.server, request: null, permission: failure }}
				fallback={null}
				latest={latest}
			/>
		</RailStep>
	));
}
