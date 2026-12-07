import { useLingui } from "@lingui/react/macro";
import { errorMessage, rawErrorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useCallback, useRef } from "react";
import { INCLUDE_ORGANIZATION } from "renderer/hooks/usePluginCatalog";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { usePluginMutations } from "../usePluginMutations";

/** Installs the plugin once its connector has an account, read fresh from the API. */
export function useInstallAfterConnect() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const { install } = usePluginMutations();
	const inFlight = useRef(new Set<string>());

	return useCallback(
		async (pluginName: string) => {
			if (inFlight.current.has(pluginName)) return;
			inFlight.current.add(pluginName);
			try {
				// Not the query cache: an invalidate from another useConnector on the
				// page can cancel a cached fetch before install runs.
				const rows = await utils.client.plugins.list
					.query(INCLUDE_ORGANIZATION)
					.catch((error: unknown) => {
						console.error(
							`[plugins] read after connect failed: ${rawErrorMessage(error)}`,
						);
						toast.error(t({ message: "Install failed" }), {
							description: errorMessage(error),
						});
						return null;
					});
				const row = rows?.find((entry) => entry.name === pluginName);
				const connected = Boolean(row?.connector && row.connections.length > 0);
				const installed = Boolean(row?.installed && row.enabled);
				if (connected && !installed)
					await install(pluginName, row?.marketplace);
			} finally {
				inFlight.current.delete(pluginName);
			}
		},
		[install, utils, t],
	);
}
