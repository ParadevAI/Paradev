import type { EventBusHandle } from "@superset/workspace-client";

const noop = () => {};
const status = { state: "closed", since: 0, probe: null } as const;
const offline: EventBusHandle = {
	on: () => noop,
	watchFs: noop,
	unwatchFs: noop,
	watchFsFile: noop,
	unwatchFsFile: noop,
	watchGit: noop,
	unwatchGit: noop,
	retain: () => noop,
	reconnect: noop,
	getConnectionStatus: () => status,
	subscribeConnectionStatus: () => noop,
};
export function getHostEventBus() {
	return offline;
}
