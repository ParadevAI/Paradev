import { getPortSnapshot } from "@superset/macos-process-metrics";
import { PortManager } from "@superset/port-scanner";
import { treeKillWithEscalation } from "../tree-kill";

export const portManager = new PortManager({
	killFn: treeKillWithEscalation,
	readNativePortSnapshot: getPortSnapshot,
});
