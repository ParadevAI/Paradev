import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { machineSpec, workspaceMachineSize } from "@superset/shared/billing";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import { useRouter } from "expo-router";
import { useBoxOutOfMemory, useBoxPressureStore } from "@/hooks/useBoxPressure";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useLargerMachineSize } from "@/hooks/useMachineSizeOptions";
import { OutOfMemoryNotice } from "./components/OutOfMemoryNotice";

export function BoxOutOfMemoryBanner({ cloud }: { cloud: CloudWorkspaceRow }) {
	const { i18n } = useLingui();
	const { formatNumber } = useFormat();
	const router = useRouter();
	const outOfMemory = useBoxOutOfMemory(cloud.id);
	const dismissed = useBoxPressureStore(
		(state) => state.dismissed[cloud.id] === true,
	);
	const dismiss = useBoxPressureStore((state) => state.dismiss);
	const shown = outOfMemory && !dismissed;
	const larger = useLargerMachineSize(cloud, { enabled: shown });

	if (!shown) return null;
	const currentSize = workspaceMachineSize(cloud.machineSize);
	return (
		<OutOfMemoryNotice
			sizeName={i18n._(MACHINE_SIZE_NAMES[currentSize])}
			memoryGb={formatNumber(machineSpec(currentSize).memoryGb)}
			suggestedName={larger ? i18n._(MACHINE_SIZE_NAMES[larger]) : null}
			onResize={() =>
				router.push({
					pathname: "/(authenticated)/workspace/[id]/machine-size",
					params: { id: cloud.id },
				})
			}
			onDismiss={() => dismiss(cloud.id)}
		/>
	);
}
