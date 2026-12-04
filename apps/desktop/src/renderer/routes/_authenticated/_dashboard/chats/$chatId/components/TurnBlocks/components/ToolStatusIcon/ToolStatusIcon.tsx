import { type ToolBlock, toolRunning } from "@superset/chats-sync";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { LuCheck, LuLoaderCircle, LuTriangleAlert } from "react-icons/lu";

/** A tool call's state: a spinner while it runs, then a check or a warning. */
export function ToolStatusIcon({ tool }: { tool: ToolBlock }) {
	if (toolRunning(tool)) {
		return (
			<SpinningIcon
				icon={LuLoaderCircle}
				className="size-3 shrink-0 animate-[spin_1s_steps(60)_infinite]"
			/>
		);
	}
	if (tool.status === "failed") {
		return <LuTriangleAlert className="size-3 shrink-0 text-destructive" />;
	}
	return <LuCheck className="size-3 shrink-0 text-muted-foreground" />;
}
