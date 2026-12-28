import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useCallback, useRef } from "react";
import {
	hasConnectorAccount,
	INCLUDE_ORGANIZATION,
} from "renderer/hooks/usePluginCatalog";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { usePluginMutations } from "../usePluginMutations";

/**
 * Installs the plugin once its connector has an account, read fresh from the API.
 * Resolves true when the plugin is installed afterwards.
 */
export function useInstallAfterConnect() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const { install } = usePluginMutations();
	const inFlight = useRef(new Set<string>());

	return useCallback(
		async (pluginName: string, marketplace?: string): Promise<boolean> => {
			const key = marketplace ? `${pluginName}@${marketplace}` : pluginName;
			if (inFlight.current.has(key)) return false;
			inFlight.current.add(key);
			try {
				// Not the query cache: an invalidate from another useConnector on the
				// page can cancel a cached fetch before install runs.
				const rows = await utils.client.plugins.list
					.query(INCLUDE_ORGANIZATION)
					.catch((error: unknown) => {
						console.error(
							"[plugins] read after connect failed",
							pluginName,
							error,
						);
						toast.error(t({ message: "Install failed" }), {
							description: errorMessage(error),
						});
						return null;
					});
				const row = rows?.find(
					(entry) =>
						entry.name === pluginName &&
						(!marketplace || entry.marketplace === marketplace),
				);
				if (!row?.connector || !hasConnectorAccount(row)) return false;
				if (row.installed && row.enabled) return true;
				await install(pluginName, row.marketplace, {
					disabled: row.installed && !row.enabled,
				});
				return true;
			} finally {
				inFlight.current.delete(key);
			}
		},
		[install, utils, t],
	);
}
