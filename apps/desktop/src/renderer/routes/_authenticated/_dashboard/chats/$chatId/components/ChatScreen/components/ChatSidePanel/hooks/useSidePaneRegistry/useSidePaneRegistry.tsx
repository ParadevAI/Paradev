import { useLingui } from "@lingui/react/macro";
import type { Task } from "@superset/chats-core";
import type {
	PaneDefinition,
	PaneRegistry,
	RendererContext,
} from "@superset/panes";
import { useMemo } from "react";
import { replaceNewTabPane } from "renderer/routes/_authenticated/_dashboard/utils/replaceNewTabPane";
import {
	type ChatTrigger,
	TASK_UPDATES,
} from "../../../../../ChatDetailsPanel";
import type { SidePaneData } from "../../../../types";
import { sidePane, sidePaneKey } from "../../../../utils/sidePanes";
import { SidePaneContent } from "../../components/SidePaneContent";

type TitleOf = {
	[Kind in SidePaneData["kind"]]: (
		data: Extract<SidePaneData, { kind: Kind }>,
	) => string;
};

/** How each kind of tab beside the conversation is named and drawn. */
export function useSidePaneRegistry({
	tasks,
	triggers,
}: {
	tasks: Task[];
	/** Undefined until they load. */
	triggers: ChatTrigger[] | undefined;
}): PaneRegistry<SidePaneData> {
	const { t } = useLingui();
	return useMemo(() => {
		const titles: TitleOf = {
			"new-tab": () => t({ message: "New Tab" }),
			tasks: () => t({ message: "Tasks" }),
			triggers: () => t({ message: "Triggers" }),
			plugins: () => t({ message: "Plugins" }),
			memory: () => t({ message: "Memory" }),
			people: () => t({ message: "People" }),
			task: ({ taskId }) =>
				tasks.find(({ id }) => id === taskId)?.title ?? t({ message: "Task" }),
			trigger: ({ triggerId }) =>
				triggerId === TASK_UPDATES
					? t({ message: "Task updates" })
					: (triggers?.find(({ id }) => id === triggerId)?.title ??
						t({ message: "Trigger" })),
			message: () => t({ message: "Message details" }),
			workspace: ({ title }) => title ?? t({ message: "Workspace" }),
			page: ({ title }) => title ?? t({ message: "Page" }),
		};
		const definition: PaneDefinition<SidePaneData> = {
			getTitle: ({ data }) =>
				(titles[data.kind] as (data: SidePaneData) => string)(data),
			// The tab says what a pane is; only panes side by side in one tab need their own names.
			hideHeader: ({ pane }) => pane.parentDirection === null,
			renderPane: ({
				pane,
				tab,
				store,
				actions,
			}: RendererContext<SidePaneData>) => (
				<div className="h-full w-full min-w-0">
					<SidePaneContent
						data={pane.data}
						onPick={(data) =>
							replaceNewTabPane(
								store,
								{ tabId: tab.id, paneId: pane.id },
								sidePane(data),
								sidePaneKey,
							)
						}
						onTitle={(title) =>
							actions.updateData({ ...pane.data, title } as SidePaneData)
						}
						onClose={actions.close}
					/>
				</div>
			),
		};
		return Object.fromEntries(
			Object.keys(titles).map((kind) => [kind, definition]),
		);
	}, [t, tasks, triggers]);
}
