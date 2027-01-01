import { Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { LuLoaderCircle, LuZap } from "react-icons/lu";
import { TASK_UPDATES } from "../../constants";
import type { ChatTrigger, ChatTriggers } from "../../types";
import { TaskUpdatesRow } from "./components/TaskUpdatesRow";
import { TriggerRow } from "./components/TriggerRow";

interface ChatTriggersPageProps {
	/** Undefined until they load. */
	list: ChatTriggers | undefined;
	hasLoadError: boolean;
	onReload: () => void;
	/** The chat's Devs. */
	devs: Dev[];
	/** The one Dev whose triggers show, or null for every Dev's. */
	scope: string | null;
	/** The Dev a person asks for one here, when there is one. */
	devName: string | null;
	onOpen: (triggerId: string) => void;
}

export function ChatTriggersPage({
	list,
	hasLoadError,
	onReload,
	devs,
	scope,
	devName,
	onOpen,
}: ChatTriggersPageProps) {
	if (!list) {
		return hasLoadError ? (
			<div className="flex flex-col items-center gap-3 px-6 pt-10 text-center">
				<p className="text-muted-foreground text-sm">
					<Trans>Couldn't load the triggers.</Trans>
				</p>
				<Button variant="outline" size="sm" onClick={onReload}>
					<Trans>Try again</Trans>
				</Button>
			</div>
		) : (
			<div className="flex justify-center py-6 text-muted-foreground">
				<SpinningIcon icon={LuLoaderCircle} className="size-5 animate-spin" />
			</div>
		);
	}

	const isShown = ({ devId }: { devId: string }) =>
		scope === null ? devs.some(({ id }) => id === devId) : devId === scope;
	const triggers = list.triggers.filter(isShown);
	const paused = triggers.filter(({ enabled }) => !enabled);
	const commentsToday = list.taskUpdates
		.filter(isShown)
		.reduce((sum, { today }) => sum + today, 0);
	const row = (trigger: ChatTrigger) => (
		<TriggerRow
			key={trigger.id}
			trigger={trigger}
			dev={devs.find(({ id }) => id === trigger.devId)}
			onOpen={() => onOpen(trigger.id)}
			onChanged={onReload}
		/>
	);
	return (
		<div className="flex flex-col gap-4 px-2 pb-6">
			{triggers.length === 0 && (
				<div className="flex flex-col items-center gap-2 px-4 pt-10 pb-4 text-center">
					<LuZap className="size-6 text-muted-foreground" />
					<p className="font-medium text-sm">
						<Trans>No triggers yet</Trans>
					</p>
					<p className="text-muted-foreground text-xs">
						{devName ? (
							<Trans>
								Ask {devName} in the chat to watch a Slack channel or to do
								something every morning, and it shows here.
							</Trans>
						) : (
							<Trans>
								Ask a Dev in the chat to watch a Slack channel or to do
								something every morning, and it shows here.
							</Trans>
						)}
					</p>
				</div>
			)}
			<ul className="flex flex-col">
				{triggers.filter(({ enabled }) => enabled).map(row)}
				<TaskUpdatesRow
					today={commentsToday}
					onOpen={() => onOpen(TASK_UPDATES)}
				/>
			</ul>
			{paused.length > 0 && (
				<section className="flex flex-col">
					<h3 className="px-2 pb-1 font-medium text-muted-foreground text-xs">
						<Trans context="triggers">Paused</Trans>
					</h3>
					<ul className="flex flex-col">{paused.map(row)}</ul>
				</section>
			)}
		</div>
	);
}
