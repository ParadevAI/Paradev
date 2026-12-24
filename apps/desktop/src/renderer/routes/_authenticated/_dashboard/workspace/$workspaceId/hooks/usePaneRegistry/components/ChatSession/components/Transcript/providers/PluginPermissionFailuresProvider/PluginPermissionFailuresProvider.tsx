import { createContext, useContext } from "react";
import type { PluginPermissionFailure } from "../../utils/pluginPermissionFailures";

const PluginPermissionFailuresContext = createContext<
	ReadonlyMap<string, readonly PluginPermissionFailure[]>
>(new Map());

export const PluginPermissionFailuresProvider =
	PluginPermissionFailuresContext.Provider;

export function usePluginPermissionFailuresOf(
	itemId: string,
): readonly PluginPermissionFailure[] | undefined {
	return useContext(PluginPermissionFailuresContext).get(itemId);
}
