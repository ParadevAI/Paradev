import type {
	CreatePaneInput,
	GetPaneKey,
	Tab,
	WorkspaceState,
} from "@superset/panes";
import type { SidePaneData } from "../../types";

const PREVIEWED: ReadonlySet<string> = new Set<SidePaneData["kind"]>([
	"task",
	"trigger",
	"message",
	"workspace",
	"page",
]);

export const sidePane = (
	data: SidePaneData,
): CreatePaneInput<SidePaneData> => ({ kind: data.kind, data });

export const NEW_TAB = sidePane({ kind: "new-tab" });

export const sidePaneKey: GetPaneKey<SidePaneData> = ({ data }) => {
	switch (data.kind) {
		case "new-tab":
			return undefined;
		case "task":
			return `task:${data.taskId}`;
		case "trigger":
			return `trigger:${data.triggerId}`;
		case "message":
			return `message:${data.messageId}`;
		case "workspace":
			return `workspace:${data.workspaceId}`;
		case "page":
			return `page:${data.slug}`;
		default:
			return data.kind;
	}
};

/** The next task, trigger, message, workspace or page to open takes the place of this one. */
export function isPreviewTab(tab: Tab<SidePaneData>): boolean {
	const [pane, ...others] = Object.values(tab.panes);
	return (
		!!pane && others.length === 0 && !pane.pinned && PREVIEWED.has(pane.kind)
	);
}

export function panesInFront({
	tabs,
	activeTabId,
}: Pick<WorkspaceState<SidePaneData>, "tabs" | "activeTabId">): SidePaneData[] {
	const tab = tabs.find(({ id }) => id === activeTabId);
	return tab ? Object.values(tab.panes).map(({ data }) => data) : [];
}
