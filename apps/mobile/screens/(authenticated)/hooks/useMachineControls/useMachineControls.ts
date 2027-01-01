import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import type { MachineSize } from "@superset/shared/billing";
import {
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { useCloudWorkspaceActions } from "@/hooks/useCloudWorkspaceActions";
import type { MachineSizeOption } from "@/hooks/useMachineSizeOptions";
import { errorCopy } from "@/lib/errors";
import {
	isMachineBusy,
	machineJobKey,
	machineJobState,
} from "./utils/machineJobs";

interface MachineJob {
	run: () => Promise<void>;
	failedTitle: string;
	size?: MachineSize;
}

/**
 * Sleep, restart and resize for a cloud workspace's box, each behind a
 * confirmation. They are mutations keyed by workspace, so a sheet that closes
 * while one runs still reports its failure and another cannot start over it.
 */
export function useMachineControls(workspaceId: string) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const router = useRouter();
	const { sleep, restart, resize } = useCloudWorkspaceActions();
	const queryClient = useQueryClient();
	const mutationKey = machineJobKey(workspaceId);
	const jobs = useMutationState({
		filters: { mutationKey },
		select: ({ state }) => ({
			status: state.status,
			size: (state.variables as MachineJob | undefined)?.size,
		}),
	});
	const { mutate } = useMutation({
		mutationKey,
		networkMode: "always",
		mutationFn: ({ run }: MachineJob) => run(),
		onError: (error, { failedTitle }) =>
			Alert.alert(failedTitle, errorCopy(error)),
	});

	const confirm = (
		title: string,
		message: string,
		action: string,
		onConfirm: () => void,
	) =>
		Alert.alert(title, message, [
			{ style: "cancel", text: t({ message: "Cancel" }) },
			{
				style: "destructive",
				text: action,
				onPress: () => {
					// A double tap opens two alerts, and two screens can each open one.
					if (!isMachineBusy(queryClient, workspaceId)) onConfirm();
				},
			},
		]);

	const restartNotice = t({
		message:
			"A running box restarts. Files and uncommitted changes are kept. The project's start services and agent sessions start again; anything else running in a terminal stops.",
	});

	const confirmSleep = () =>
		confirm(
			t({ message: "Put workspace to sleep?" }),
			t({
				message:
					"Everything running in it stops. Files and uncommitted changes are kept. It wakes when you open it.",
			}),
			t({ message: "Put to sleep" }),
			() => {
				// The open workspace screen wakes a box that falls asleep.
				router.dismissTo("/(authenticated)/(home)");
				mutate({
					run: () => sleep(workspaceId),
					failedTitle: t({ message: "Couldn't put workspace to sleep" }),
				});
			},
		);

	const confirmRestart = ({
		onConfirmed,
		onRestarted,
	}: {
		onConfirmed?: () => void;
		onRestarted?: () => void;
	} = {}) =>
		confirm(
			t({ message: "Restart workspace" }),
			restartNotice,
			t({ message: "Restart" }),
			() => {
				onConfirmed?.();
				mutate({
					run: async () => {
						await restart(workspaceId);
						onRestarted?.();
					},
					failedTitle: t({ message: "Couldn't restart workspace" }),
				});
			},
		);

	const confirmResize = (
		{ size, name: pendingName }: MachineSizeOption,
		{ asleep, onResized }: { asleep: boolean; onResized: () => void },
	) =>
		confirm(
			t({ message: "Change machine size" }),
			asleep
				? t({
						message:
							"The workspace stays asleep and wakes at the new size. Files and uncommitted changes are kept.",
					})
				: restartNotice,
			t({ message: `Change to ${pendingName}` }),
			() =>
				mutate({
					size,
					failedTitle: t({ message: "Couldn't change machine size" }),
					run: async () => {
						const result = await resize(workspaceId, size, { asleep });
						onResized();
						if (
							!result.restarted ||
							result.boxVcpus === null ||
							result.boxVcpus === result.vcpus
						)
							return;
						const actual = formatNumber(result.boxVcpus);
						const wanted = formatNumber(result.vcpus);
						Alert.alert(
							t({
								message: `The box came back at ${actual} vCPU instead of ${wanted}. Restart it to try again.`,
							}),
						);
					},
				}),
		);

	return {
		...machineJobState(jobs),
		confirmSleep,
		confirmRestart,
		confirmResize,
	};
}
