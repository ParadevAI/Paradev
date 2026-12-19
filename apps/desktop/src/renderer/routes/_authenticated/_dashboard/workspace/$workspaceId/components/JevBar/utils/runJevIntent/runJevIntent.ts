import type { JevIntent } from "main/lib/jev/jev-types";
import {
	createJevActions,
	type JevActionContext,
	type JevActions,
} from "../jevActions";

type Run<Type extends JevIntent["type"]> = (
	actions: JevActions,
	intent: Extract<JevIntent, { type: Type }>,
) => unknown;

/** Which action carries out each decision. */
const RUN: { [Type in JevIntent["type"]]: Run<Type> } = {
	newTerminal: (actions, { name }) => actions.openTerminal(name),
	newAgent: (actions, { agentId, name }) => actions.startAgent(agentId, name),
	openTool: (actions, { tool, url }) => actions.openTool(tool, url),
	closePanes: (actions, { paneIds }) => actions.closePanes(paneIds),
	focusPane: (actions, { paneId }) => actions.focusPane(paneId),
	renameTab: (actions, { tabId, title }) => actions.renameTab(tabId, title),
	mergeTabs: (actions, { tabIds }) => actions.mergeTabs(tabIds),
	unmergeTab: (actions, { tabId }) => actions.unmergeTab(tabId),
	popOutPane: (actions, { paneId }) => actions.popOutPane(paneId),
	layout: (actions, { tabId, rows }) => actions.setLayout(tabId, rows),
	split: (actions, { direction }) => actions.splitPane(direction),
	sidebar: (actions, { open }) => actions.showSidebar(open),
	zen: (actions, { on }) => actions.setZen(on),
};

export async function runJevIntent(
	intent: JevIntent,
	context: JevActionContext,
): Promise<void> {
	const run = RUN[intent.type] as Run<JevIntent["type"]>;
	await run(createJevActions(context), intent);
}
