import { useLingui } from "@lingui/react/macro";
import { prompt } from "@superset/alert-prompt";
import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { Alert, Share } from "react-native";
import { useCloudWorkspaceActions } from "@/hooks/useCloudWorkspaceActions";
import { useDeleteWorkspace } from "@/hooks/useDeleteWorkspace";
import type { HostWorkspaceRow } from "@/hooks/useHostWorkspaces";
import type { OrgHost } from "@/hooks/useOrgHosts";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { isSandboxHost } from "@/lib/sandbox-access";
import { workspaceShareUrl } from "@/lib/web-links";
import { useArchiveAndLeave } from "../useArchiveAndLeave";

export function useWorkspaceHeaderActions(
	workspace: HostWorkspaceRow | null,
	host: OrgHost | null,
	cloudRow: { id: string; name: string } | null = null,
) {
	const { t } = useLingui();
	const router = useRouter();
	const queryClient = useQueryClient();
	const cloud = useCloudWorkspaceActions();
	const remove = useDeleteWorkspace();
	const archiveAndLeave = useArchiveAndLeave();
	// A sandbox is its own host, keyed by the workspace's id; its name and its
	// lifetime belong to the cloud row, not to anything the sandbox serves.
	const isCloud =
		cloudRow !== null || (host !== null && isSandboxHost(host.machineId));
	const target = workspace ?? cloudRow;

	const renameWorkspace = async () => {
		if (!target) return;
		if (!isCloud && !host) {
			Alert.alert(
				t({
					message: "Host is not online",
				}),
			);
			return;
		}
		const name = await prompt({
			title: t({
				message: "Rename workspace",
			}),
			defaultValue: target.name,
			confirmText: t({ message: "Rename" }),
			selectText: true,
		});
		const trimmed = name?.trim();
		if (!trimmed || trimmed === target.name) return;
		try {
			if (isCloud) {
				await cloud.rename(target.id, trimmed);
			} else if (host) {
				const hostUrl = hostServiceUrl(host.organizationId, host.machineId);
				await getHostServiceClientByUrl(hostUrl).workspace.update.mutate({
					id: target.id,
					name: trimmed,
				});
			}
		} catch {
			Alert.alert(t({ message: "Rename failed" }));
		}
		void queryClient.invalidateQueries({
			queryKey: ["host-service", "workspaces", "list"],
		});
	};

	const deleteWorkspace = () => {
		if (!target) return;
		if (isCloud) {
			archiveAndLeave(target.id);
			return;
		}
		if (!host || !workspace) {
			Alert.alert(
				t({
					message: "Host is not online",
				}),
			);
			return;
		}
		remove(
			{
				id: workspace.id,
				name: workspace.name,
				type: workspace.type,
				hostId: host.machineId,
				organizationId: host.organizationId,
				hostUrl: hostServiceUrl(host.organizationId, host.machineId),
			},
			// Nothing on this screen outlives the workspace: every panel below
			// reads a row that is now gone, and the host placeholder it falls
			// back to describes a machine that is perfectly fine. Leave for the
			// list the moment the delete is decided.
			() => router.dismissTo("/(authenticated)/(home)"),
		);
	};

	const copyId = (onCopied?: () => void) => {
		if (target) void Clipboard.setStringAsync(target.id).then(onCopied);
	};

	const copyLink = (onCopied?: () => void) => {
		if (!target) return;
		void Clipboard.setStringAsync(workspaceShareUrl(target.id)).then(onCopied);
	};

	// A cloud workspace opens its people sheet; `anchor` places the iPad share popover otherwise.
	const shareWorkspace = (anchor?: number) => {
		if (!target) return;
		if (isCloud) {
			router.push({
				pathname: "/(authenticated)/workspace/[id]/share",
				params: { id: target.id },
			});
			return;
		}
		void Share.share({ url: workspaceShareUrl(target.id) }, { anchor });
	};

	return {
		renameWorkspace,
		deleteWorkspace,
		copyId,
		copyLink,
		shareWorkspace,
	};
}
