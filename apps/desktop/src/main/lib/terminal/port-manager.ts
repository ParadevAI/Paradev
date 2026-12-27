import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { PortManager } from "@superset/port-scanner";
import { treeKillWithEscalation } from "../tree-kill";

export const portManager = new PortManager({
	killFn: treeKillWithEscalation,
	getAppHomeDir: resolveAppHomeDir,
});
