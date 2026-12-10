import { useLingui } from "@lingui/react/macro";
import { type ToolBlock, toolRunning } from "@superset/chats-sync";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { LuCheck, LuLoaderCircle, LuTriangleAlert } from "react-icons/lu";

/** A tool call's state: a spinner while it runs, then a check or a warning. */
export function ToolStatusIcon({ tool }: { tool: ToolBlock }) {
	const { t } = useLingui();
	if (toolRunning(tool)) {
		return (
			<SpinningIcon
				icon={LuLoaderCircle}
				aria-label={t({ message: "Running", context: "tool call status" })}
				className="size-3 shrink-0 animate-[spin_1s_steps(60)_infinite] motion-reduce:animate-none"
			/>
		);
	}
	if (tool.status === "failed") {
		return (
			<LuTriangleAlert
				role="img"
				aria-label={t({ message: "Failed", context: "tool call status" })}
				className="size-3 shrink-0 text-destructive"
			/>
		);
	}
	return (
		<LuCheck
			aria-hidden="true"
			className="size-3 shrink-0 text-muted-foreground"
		/>
	);
}
