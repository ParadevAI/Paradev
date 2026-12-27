import { usePluginPermissionFailuresOf } from "../../../../../../providers/PluginPermissionFailuresProvider";
import { usePluginAccess } from "../../../../../../providers/TranscriptPluginsProvider";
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
	const access = usePluginAccess();
	if (access === "pending") return null;
	const visible =
		access === "owner"
			? Array.from(
					new Map(
						failures?.filter((f) => !f.recovered).map((f) => [f.server, f]),
					).values(),
				)
			: failures;
	return visible?.map((failure) => (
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
