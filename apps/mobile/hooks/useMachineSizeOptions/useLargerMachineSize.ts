import {
	type MachineSize,
	nextMachineSize,
	workspaceMachineSize,
} from "@superset/shared/billing";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useMachineSizeOptions } from "./useMachineSizeOptions";

/** The next size up for this workspace: null when the plan offers none, undefined until the sizes load. */
export function useLargerMachineSize(
	cloud: Pick<CloudWorkspaceRow, "machineSize">,
	{ enabled = true }: { enabled?: boolean } = {},
): MachineSize | null | undefined {
	const { options } = useMachineSizeOptions({ enabled });
	if (options.length === 0) return undefined;
	const current = workspaceMachineSize(cloud.machineSize);
	const next = nextMachineSize(
		options.map((option) => option.size),
		current,
	);
	return next === current ? null : next;
}
