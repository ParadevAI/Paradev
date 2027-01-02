import { useLingui } from "@lingui/react/macro";
import { isMachineSize, type MachineSize } from "@superset/shared/billing";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import { useMachineSizeOptions } from "@/hooks/useMachineSizeOptions";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useCloudCreateSelection } from "../useCloudCreateSelection";
import { resolveMachineSize } from "./utils/resolveMachineSize";

/**
 * The branch and the size the next cloud workspace of `projectId` gets, which
 * both depend on its environment.
 */
export function useCloudSettings(
	projectId: string | null,
	{ enabled = true }: { enabled?: boolean } = {},
) {
	const { i18n } = useLingui();
	const { environment, environmentsQuery } = useCloudCreateSelection(projectId);
	const environmentId = environment?.id ?? null;
	const repository = environment?.repositories[0] ?? null;
	const defaultBranch = repository?.defaultBranch ?? null;

	const pickedBranch = useNewSessionPreferencesStore(
		(state) => state.baseBranch,
	);
	const setBaseBranch = useNewSessionPreferencesStore(
		(state) => state.setBaseBranch,
	);
	const savedSize = useNewSessionPreferencesStore((state) =>
		environmentId
			? (state.machineSizeByEnvironment[environmentId] ?? null)
			: null,
	);
	const setMachineSize = useNewSessionPreferencesStore(
		(state) => state.setMachineSize,
	);

	const sizes = useMachineSizeOptions({ enabled });
	const environmentSize = environment?.machineSize;
	const sizeInputs = {
		offered: sizes.options.map((option) => option.size),
		environmentSize: isMachineSize(environmentSize) ? environmentSize : null,
		planDefault: sizes.defaultSize,
	};
	const { size, picked: pickedSize } = resolveMachineSize({
		...sizeInputs,
		saved: savedSize,
	});

	return {
		environment,
		environmentsQuery,
		repositoryId: repository?.id ?? null,
		defaultBranch,
		branch: pickedBranch ?? defaultBranch,
		sizes,
		size,
		sizeName: size ? i18n._(MACHINE_SIZE_NAMES[size]) : null,
		/** Null = the default size. */
		pickedSize,
		changed: pickedBranch !== null || pickedSize !== null,
		pickSize: (next: MachineSize) => {
			if (!environmentId) return;
			const { picked } = resolveMachineSize({ ...sizeInputs, saved: next });
			setMachineSize(environmentId, picked);
		},
		reset: () => {
			setBaseBranch(null);
			if (environmentId) setMachineSize(environmentId, null);
		},
	};
}
