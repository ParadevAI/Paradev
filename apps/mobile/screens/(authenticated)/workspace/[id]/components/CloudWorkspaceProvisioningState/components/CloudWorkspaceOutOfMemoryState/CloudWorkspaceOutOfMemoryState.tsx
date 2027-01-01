import { useRouter } from "expo-router";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useLargerMachineSize } from "@/hooks/useMachineSizeOptions";
import { useMachineControls } from "@/screens/(authenticated)/hooks/useMachineControls";
import { OutOfMemoryView } from "./components/OutOfMemoryView";

export function CloudWorkspaceOutOfMemoryState({
	cloud,
	onRetry,
	retrying,
}: {
	cloud: CloudWorkspaceRow;
	onRetry: () => void;
	retrying: boolean;
}) {
	const router = useRouter();
	const larger = useLargerMachineSize(cloud);
	const { busy, confirmRestart } = useMachineControls(cloud.id);

	return (
		<OutOfMemoryView
			cloud={cloud}
			largestSize={larger === null}
			restarting={busy}
			retrying={retrying}
			onResize={() =>
				router.push({
					pathname: "/(authenticated)/workspace/[id]/machine-size",
					params: { id: cloud.id },
				})
			}
			onRestart={() => confirmRestart()}
			onRetry={onRetry}
		/>
	);
}
