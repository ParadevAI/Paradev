import { useLingui } from "@lingui/react/macro";
import { workspaceMachineSize } from "@superset/shared/billing";
import {
	isAwakeCloudWorkspaceStatus,
	isLiveCloudWorkspaceStatus,
} from "@superset/shared/cloud-workspace-status";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import { useRouter } from "expo-router";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useMachineControls } from "@/screens/(authenticated)/hooks/useMachineControls";
import { MachineActions } from "./components/MachineActions";

/** The controls of a cloud workspace's box; a box being made or gone has none. */
export function WorkspaceMachine({ cloud }: { cloud: CloudWorkspaceRow }) {
	const { i18n } = useLingui();
	const router = useRouter();
	const { busy, confirmSleep, confirmRestart } = useMachineControls(cloud.id);

	if (!isLiveCloudWorkspaceStatus(cloud.status)) return null;
	return (
		<MachineActions
			sizeName={i18n._(
				MACHINE_SIZE_NAMES[workspaceMachineSize(cloud.machineSize)],
			)}
			awake={isAwakeCloudWorkspaceStatus(cloud.status)}
			busy={busy}
			onResize={() =>
				router.push({
					pathname: "/(authenticated)/workspace/[id]/machine-size",
					params: { id: cloud.id },
				})
			}
			onRestart={() => confirmRestart({ onConfirmed: () => router.back() })}
			onSleep={confirmSleep}
		/>
	);
}
