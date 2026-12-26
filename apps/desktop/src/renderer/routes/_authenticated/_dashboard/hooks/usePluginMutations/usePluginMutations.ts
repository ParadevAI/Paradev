import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	getPluginByName,
	organizationIdOfMarketplace,
} from "@superset/shared/plugins";
import { toast } from "@superset/ui/sonner";
import { useMutationState } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { getMutationKey } from "@trpc/react-query";
import { INCLUDE_ORGANIZATION } from "renderer/hooks/usePluginCatalog";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { posthog } from "renderer/lib/posthog";

const displayName = (name: string) =>
	getPluginByName(name)?.interface.displayName ?? name;

function usePendingNames(mutationKey: unknown[]): string[] {
	return useMutationState({
		filters: { mutationKey, status: "pending" },
		select: (mutation) => (mutation.state.variables as { name: string }).name,
	});
}

function usePendingPluginNames(): string[] {
	return [
		...usePendingNames(getMutationKey(electronTrpc.plugins.install)),
		...usePendingNames(getMutationKey(electronTrpc.plugins.uninstall)),
		...usePendingNames(getMutationKey(electronTrpc.plugins.setEnabled)),
		...usePendingNames(getMutationKey(cloudTrpc.plugins.install)),
	];
}

/** Install/uninstall with shared toasts, analytics, and invalidation. */
export function usePluginMutations() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const machineUtils = electronTrpc.useUtils();
	const navigate = useNavigate();
	const pendingPluginNames = usePendingPluginNames();

	const accountInstall = cloudTrpc.plugins.install.useMutation();
	const accountUninstall = cloudTrpc.plugins.uninstall.useMutation();
	const accountSetEnabled = cloudTrpc.plugins.setEnabled.useMutation();

	const invalidate = async () => {
		await Promise.all([
			utils.plugins.list.invalidate(),
			utils.plugins.connections.list.invalidate(),
			machineUtils.plugins.organizationVersions.invalidate(),
			machineUtils.plugins.installedIcons.invalidate(),
		]);
	};

	const machineSetEnabled = electronTrpc.plugins.setEnabled.useMutation();

	const wasDisabled = (name: string, marketplace?: string) =>
		utils.plugins.list
			.getData(INCLUDE_ORGANIZATION)
			?.some(
				(row) =>
					row.name === name &&
					(!marketplace || row.marketplace === marketplace) &&
					row.installed &&
					!row.enabled,
			) ?? false;

	const syncAccountInstall = async (
		name: string,
		marketplace: string | undefined,
		reenable: boolean,
	): Promise<boolean> => {
		try {
			await accountInstall.mutateAsync({ name, marketplace });
			if (reenable) {
				await machineSetEnabled.mutateAsync({
					name,
					marketplace,
					enabled: true,
				});
				await accountSetEnabled.mutateAsync({
					name,
					marketplace,
					enabled: true,
				});
			}
			return true;
		} catch (error) {
			toast.warning(
				t({
					message: `${displayName(name)} is set up on this machine, but not on your account`,
				}),
				{ description: errorMessage(error) },
			);
			return false;
		} finally {
			await invalidate();
		}
	};

	const warnUnreachableTools = (name: string, mcpError: string | null) => {
		if (!mcpError) return;
		toast.warning(
			t({
				message: `Agents cannot reach ${displayName(name)}'s tools`,
			}),
			{ description: mcpError },
		);
	};

	const installMutation = electronTrpc.plugins.install.useMutation({
		onSuccess: (data, variables) => {
			posthog.capture("plugin_installed", { plugin: variables.name });
			warnUnreachableTools(variables.name, data.mcpError);
			toast.success(
				t({
					message: `${displayName(variables.name)} installed`,
				}),
				{
					description: t({
						message: "Takes effect in new agent sessions.",
					}),
				},
			);
		},
		onError: (error) => {
			toast.error(
				t({
					message: "Install failed",
				}),
				{ description: errorMessage(error) },
			);
		},
	});
	const machineSync = electronTrpc.plugins.sync.useMutation();
	const uninstallMutation = electronTrpc.plugins.uninstall.useMutation({
		onSuccess: async (_data, variables) => {
			let disconnected = 0;
			const organizationId = variables.marketplace
				? organizationIdOfMarketplace(variables.marketplace)
				: null;
			try {
				const result = await accountUninstall.mutateAsync({
					name: variables.name,
					marketplace: variables.marketplace,
				});
				disconnected = result.disconnected;
				if (organizationId) await machineSync.mutateAsync({ organizationId });
			} catch (error) {
				if (organizationId) {
					await invalidate();
					toast.error(t({ message: "Uninstall failed" }), {
						description: errorMessage(error),
					});
					return;
				}
				toast.warning(
					t({
						message: `${displayName(variables.name)} is set up on this machine, but not on your account`,
					}),
					{ description: errorMessage(error) },
				);
			} finally {
				await invalidate();
			}
			posthog.capture("plugin_uninstalled", { plugin: variables.name });
			toast.warning(
				t({
					message: `${displayName(variables.name)} uninstalled`,
				}),
				{
					description:
						disconnected > 0
							? t({ message: "Its connected accounts were disconnected." })
							: t({ message: "Takes effect in new agent sessions." }),
				},
			);
		},
		onError: (error) => {
			toast.error(
				t({
					message: "Uninstall failed",
				}),
				{ description: errorMessage(error) },
			);
		},
	});

	const updateMutation = electronTrpc.plugins.install.useMutation({
		onSuccess: (data, variables) => {
			posthog.capture("plugin_updated", { plugin: variables.name });
			warnUnreachableTools(variables.name, data.mcpError);
			toast.success(
				t({
					message: `${displayName(variables.name)} updated`,
				}),
				{
					description: t({
						message: "Takes effect in new agent sessions.",
					}),
				},
			);
		},
		onError: (error) => {
			toast.error(
				t({
					message: "Could not update plugin",
				}),
				{ description: errorMessage(error) },
			);
		},
	});

	const install = async (
		name: string,
		marketplace?: string,
		options?: { disabled?: boolean },
	): Promise<boolean> => {
		const reenable = options?.disabled ?? wasDisabled(name, marketplace);
		await installMutation.mutateAsync({ name, marketplace });
		return await syncAccountInstall(name, marketplace, reenable);
	};

	const add = async (name: string, marketplace?: string): Promise<boolean> => {
		navigate({ to: "/plugins/$pluginName", params: { pluginName: name } });
		return await install(name, marketplace);
	};

	const update = async (
		name: string,
		marketplace?: string,
	): Promise<boolean> => {
		const reenable = wasDisabled(name, marketplace);
		await updateMutation.mutateAsync({ name, marketplace });
		return await syncAccountInstall(name, marketplace, reenable);
	};

	const disable = async (name: string, marketplace?: string) => {
		try {
			await machineSetEnabled.mutateAsync({
				name,
				marketplace,
				enabled: false,
			});
			await accountSetEnabled.mutateAsync({
				name,
				marketplace,
				enabled: false,
			});
			posthog.capture("plugin_disabled", { plugin: name });
			toast.success(t({ message: `${displayName(name)} disabled` }), {
				description: t({ message: "Takes effect in new agent sessions." }),
			});
		} catch (error) {
			toast.error(t({ message: "Could not disable plugin" }), {
				description: errorMessage(error),
			});
		} finally {
			await invalidate();
		}
	};

	return {
		add,
		update,
		install,
		disable,
		uninstall: (name: string, marketplace?: string) =>
			uninstallMutation.mutate({ name, marketplace }),
		pendingPluginNames,
		isBusy:
			installMutation.isPending ||
			updateMutation.isPending ||
			uninstallMutation.isPending ||
			machineSync.isPending ||
			machineSetEnabled.isPending ||
			accountInstall.isPending ||
			accountUninstall.isPending ||
			accountSetEnabled.isPending,
	};
}
