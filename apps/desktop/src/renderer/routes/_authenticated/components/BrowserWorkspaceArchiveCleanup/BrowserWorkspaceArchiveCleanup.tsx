import { useEffect, useRef } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { browserRuntimeRegistry } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { watchWorkspaceArchive } from "./utils/watchWorkspaceArchive";

function watchHostWorkspace(url: string, workspaceId: string): () => void {
	const bus = getHostEventBus(url);
	return watchWorkspaceArchive({
		onWorkspaceChanged: (listener) =>
			bus.on("workspace:changed", workspaceId, (_id, { workspace }) =>
				listener(workspace),
			),
		connection: bus,
		readWorkspace: () =>
			getHostServiceClientByUrl(url).workspace.get.query({ id: workspaceId }),
		destroy: () => browserRuntimeRegistry.destroyWorkspace(workspaceId),
	});
}

export function BrowserWorkspaceArchiveCleanup() {
	const { findWorkspace, cache } = useHostWorkspaces();
	const { machineId } = useLocalHostService();
	const watches = useRef(
		new Map<
			string,
			{ hostId: string; url: string | null; stop?: () => void }
		>(),
	);

	useEffect(() => {
		const sync = () => {
			const ids = browserRuntimeRegistry.workspaceIds();
			for (const [id, watch] of watches.current) {
				if (ids.has(id)) continue;
				watch.stop?.();
				watches.current.delete(id);
			}
			for (const id of ids) {
				const previous = watches.current.get(id);
				const hostId =
					findWorkspace(id)?.hostId ?? previous?.hostId ?? machineId;
				if (!hostId) continue;
				const url = cache.isSandboxHost(hostId)
					? null
					: cache.resolveHostUrl(hostId);
				if (previous?.url === url && previous.hostId === hostId) continue;
				previous?.stop?.();
				const stop = url ? watchHostWorkspace(url, id) : undefined;
				watches.current.set(id, { hostId, url, stop });
			}
		};
		sync();
		return browserRuntimeRegistry.onWorkspaceChange(sync);
	}, [findWorkspace, cache, machineId]);

	useEffect(
		() => () => {
			for (const watch of watches.current.values()) watch.stop?.();
			watches.current.clear();
		},
		[],
	);

	return null;
}
