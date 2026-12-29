import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	DEFAULT_MARKETPLACE,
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

interface PluginRef {
	name: string;
	marketplace?: string;
}

const isSamePlugin = (a: PluginRef, b: PluginRef) =>
	a.name === b.name &&
	(a.marketplace ?? DEFAULT_MARKETPLACE) ===
		(b.marketplace ?? DEFAULT_MARKETPLACE);

function usePendingMutations(mutationKey: unknown[]): PluginRef[] {
	return useMutationState({
		filters: { mutationKey, status: "pending" },
		select: (mutation) => mutation.state.variables as PluginRef,
	});
}

function usePendingPlugins(): PluginRef[] {
	return [
		...usePendingMutations(getMutationKey(electronTrpc.plugins.install)),
		...usePendingMutations(getMutationKey(electronTrpc.plugins.uninstall)),
		...usePendingMutations(getMutationKey(electronTrpc.plugins.setEnabled)),
		...usePendingMutations(getMutationKey(cloudTrpc.plugins.install)),
	];
}

/** Install/uninstall with shared toasts, analytics, and invalidation. */
export function usePluginMutations() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const machineUtils = electronTrpc.useUtils();
	const navigate = useNavigate();
	const pendingPlugins = usePendingPlugins();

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

	const listed = (plugin: PluginRef) =>
		utils.plugins.list
			.getData(INCLUDE_ORGANIZATION)
			?.find((row) => isSamePlugin(row, plugin));

	const displayName = (plugin: PluginRef) =>
		listed(plugin)?.displayName ??
		getPluginByName(plugin.name)?.interface.displayName ??
		plugin.name;

	const wasDisabled = (name: string, marketplace: string) => {
		const row = listed({ name, marketplace });
		return row?.installed === true && !row.enabled;
	};

	const syncAccountInstall = async (
		name: string,
		marketplace: string,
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
					message: `${displayName({ name, marketplace })} is set up on this machine, but not on your account`,
				}),
				{ description: errorMessage(error) },
			);
			return false;
		} finally {
			await invalidate();
		}
	};

	const warnUnreachableTools = (plugin: PluginRef, mcpError: string | null) => {
		if (!mcpError) return;
		toast.warning(
			t({
				message: `Agents cannot reach ${displayName(plugin)}'s tools`,
			}),
			{ description: mcpError },
		);
	};

	const installMutation = electronTrpc.plugins.install.useMutation({
		onSuccess: (data, variables) => {
			posthog.capture("plugin_installed", { plugin: variables.name });
			warnUnreachableTools(variables, data.mcpError);
			toast.success(
				t({
					message: `${displayName(variables)} installed`,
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
						message: `${displayName(variables)} is set up on this machine, but not on your account`,
					}),
					{ description: errorMessage(error) },
				);
			} finally {
				await invalidate();
			}
			posthog.capture("plugin_uninstalled", { plugin: variables.name });
			toast.warning(
				t({
					message: `${displayName(variables)} uninstalled`,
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
			warnUnreachableTools(variables, data.mcpError);
			toast.success(
				t({
					message: `${displayName(variables)} updated`,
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
		marketplace: string = DEFAULT_MARKETPLACE,
		options?: { disabled?: boolean },
	): Promise<boolean> => {
		const reenable = options?.disabled ?? wasDisabled(name, marketplace);
		await installMutation.mutateAsync({ name, marketplace });
		return await syncAccountInstall(name, marketplace, reenable);
	};

	const add = async (name: string, marketplace: string): Promise<boolean> => {
		navigate({
			to: "/plugins/$pluginName",
			params: { pluginName: name },
			search: { marketplace },
		});
		return await install(name, marketplace);
	};

	const update = async (
		name: string,
		marketplace: string,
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
			toast.success(
				t({ message: `${displayName({ name, marketplace })} disabled` }),
				{
					description: t({ message: "Takes effect in new agent sessions." }),
				},
			);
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
		isPluginPending: (plugin: PluginRef) =>
			pendingPlugins.some((pending) => isSamePlugin(pending, plugin)),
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
