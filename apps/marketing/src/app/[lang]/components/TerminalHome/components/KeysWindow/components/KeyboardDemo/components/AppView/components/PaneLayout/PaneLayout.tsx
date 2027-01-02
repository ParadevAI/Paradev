import { cn } from "@superset/ui/utils";
import { type DemoWorkspace, isSplit, type Layout } from "../../../../appState";
import { PaneContent } from "../PaneContent";

interface PaneLayoutProps {
	layout: Layout;
	focusedPaneId: number;
	workspace: DemoWorkspace;
	isPart?: boolean;
}

export function PaneLayout({
	layout,
	focusedPaneId,
	workspace,
	isPart,
}: PaneLayoutProps) {
	if (isSplit(layout)) {
		return (
			<div
				className={cn(
					"flex min-h-0 min-w-0 flex-1 divide-(color:--tty-line)",
					layout.direction === "down" ? "flex-col divide-y" : "divide-x",
				)}
			>
				{[layout.first, layout.second].map((child) => (
					<PaneLayout
						key={child.id}
						layout={child}
						focusedPaneId={focusedPaneId}
						workspace={workspace}
						isPart
					/>
				))}
			</div>
		);
	}

	const focused = layout.id === focusedPaneId;
	return (
		<div
			className={cn(
				"min-h-0 min-w-0 flex-1 overflow-hidden",
				focused && isPart && "outline outline-brand -outline-offset-1",
			)}
		>
			<PaneContent kind={layout.kind} focused={focused} workspace={workspace} />
		</div>
	);
}
