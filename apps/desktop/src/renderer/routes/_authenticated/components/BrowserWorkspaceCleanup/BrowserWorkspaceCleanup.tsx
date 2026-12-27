import { useEffect, useRef } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { browserRuntimeRegistry } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export function BrowserWorkspaceCleanup() {
	const { findWorkspace, cache } = useHostWorkspaces();
	const { machineId } = useLocalHostService();
	const watches = useRef(
		new Map<
			string,
			{ hostId: string; url: string | null; close?: () => void }
		>(),
	);

	useEffect(() => {
		const sync = () => {
			const ids = browserRuntimeRegistry.workspaceIds();
			for (const [id, watch] of watches.current) {
				if (ids.has(id)) continue;
				watch.close?.();
				watches.current.delete(id);
			}
			for (const id of ids) {
				const previous = watches.current.get(id);
				// The row disappears before teardown finishes. Keep watching its
				// host through rollback, and across changes to the host's URL.
				const hostId =
					findWorkspace(id)?.hostId ?? previous?.hostId ?? machineId;
				if (!hostId) continue;
				const url = cache.isSandboxHost(hostId)
					? null
					: cache.resolveHostUrl(hostId);
				if (previous?.url === url && previous.hostId === hostId) continue;
				previous?.close?.();
				const close = url
					? getHostEventBus(url).on(
							"workspace:deletion-committed",
							id,
							(workspaceId) =>
								browserRuntimeRegistry.destroyWorkspace(workspaceId),
						)
					: undefined;
				watches.current.set(id, { hostId, url, close });
			}
		};
		sync();
		return browserRuntimeRegistry.onWorkspaceChange(sync);
	}, [findWorkspace, cache, machineId]);

	useEffect(
		() => () => {
			for (const watch of watches.current.values()) watch.close?.();
			watches.current.clear();
		},
		[],
	);

	return null;
}
