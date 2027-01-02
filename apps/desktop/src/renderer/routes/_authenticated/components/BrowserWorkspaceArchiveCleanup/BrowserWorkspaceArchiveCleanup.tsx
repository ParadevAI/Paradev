import { useEffect, useRef } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { browserRuntimeRegistry } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	syncWorkspaceWatches,
	type WorkspaceWatch,
} from "./utils/syncWorkspaceWatches";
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
	const watches = useRef(new Map<string, WorkspaceWatch>());

	useEffect(() => {
		const resolveHost = (id: string, previousHostId: string | undefined) => {
			const hostId = findWorkspace(id)?.hostId ?? previousHostId ?? machineId;
			if (!hostId) return null;
			const url = cache.isSandboxHost(hostId)
				? null
				: cache.resolveHostUrl(hostId);
			return { hostId, url };
		};
		const sync = () =>
			syncWorkspaceWatches(
				watches.current,
				browserRuntimeRegistry.workspaceIds(),
				resolveHost,
				watchHostWorkspace,
			);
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
