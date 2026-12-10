import type { ForwardablePort } from "renderer/routes/_authenticated/_dashboard/hooks/useForwardCloudPort";
import { type PortForward, portForwardId } from "shared/types";

export function selectPortsToPrompt<T extends ForwardablePort>({
	ports,
	offered,
	findForward,
}: {
	ports: T[];
	offered: Set<string>;
	findForward: (port: T) => PortForward | null;
}): T[] {
	const selected: T[] = [];
	for (const port of ports) {
		const id = portForwardId({
			hostUrl: port.hostUrl,
			workspaceId: port.workspaceId,
			remotePort: port.port,
		});
		if (offered.has(id)) continue;
		offered.add(id);
		if (findForward(port)) continue;
		selected.push(port);
	}
	return selected;
}
