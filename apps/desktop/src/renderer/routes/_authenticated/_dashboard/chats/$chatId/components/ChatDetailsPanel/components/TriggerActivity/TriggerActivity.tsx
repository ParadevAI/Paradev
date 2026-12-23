import { Trans, useLingui } from "@lingui/react/macro";
import { type ChatState, threadIdOfEvent } from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { LuLoaderCircle } from "react-icons/lu";
import { EventRow } from "../../../EventRow";
import type { SubscribeToSignals } from "../../hooks/useTriggerSignals";
import { type TriggerEvent, useTriggerEvents } from "./hooks/useTriggerEvents";

export interface TriggerActivityProps {
	chatId: string;
	triggerId: string;
	devId: string | null;
	named: boolean;
	today: number;
	state: ChatState;
	now: Date;
	subscribe: SubscribeToSignals;
	onOpenTask: (taskId: string) => void;
	onShowMessage: (messageId: string) => void;
	/** Opens the thread that took an event; absent while the server has no threads. */
	onOpenThread?: (threadId: string) => void;
}

export function TriggerActivity({
	chatId,
	triggerId,
	devId,
	named,
	today,
	state,
	now,
	subscribe,
	onOpenTask,
	onShowMessage,
	onOpenThread,
}: TriggerActivityProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const count = formatNumber(today);
	const {
		events,
		isError,
		refetch,
		hasNextPage,
		isFetchingNextPage,
		fetchNextPage,
	} = useTriggerEvents({ chatId, triggerId, devId, subscribe });
	const target = ({ id, taskId, link, messageId }: TriggerEvent) => {
		if (taskId && state.tasks.some((task) => task.id === taskId))
			return { onOpen: () => onOpenTask(taskId) };
		const threadId =
			onOpenThread && threadIdOfEvent(state, { runId: id, messageId });
		if (threadId) return { onOpen: () => onOpenThread(threadId) };
		if (link) return { href: link };
		return messageId ? { onOpen: () => onShowMessage(messageId) } : {};
	};
	return (
		<section>
			<h3 className="flex items-center justify-between gap-2 pb-1 font-medium text-muted-foreground text-xs">
				<Trans>Activity</Trans>
				{today > 0 && (
					<span className="font-normal">
						{t({ message: `${count} today` })}
					</span>
				)}
			</h3>
			{!events ? (
				isError ? (
					<div className="flex flex-col items-center gap-3 px-6 pt-8 text-center">
						<p className="text-muted-foreground text-sm">
							<Trans>Couldn't load the events.</Trans>
						</p>
						<Button variant="outline" size="sm" onClick={() => void refetch()}>
							<Trans>Try again</Trans>
						</Button>
					</div>
				) : (
					<div className="flex justify-center py-6 text-muted-foreground">
						<SpinningIcon
							icon={LuLoaderCircle}
							className="size-5 animate-spin"
						/>
					</div>
				)
			) : events.length === 0 ? (
				<p className="py-3 text-muted-foreground text-sm">
					<Trans>Nothing came in yet.</Trans>
				</p>
			) : (
				<>
					<ul className="-mx-2 flex flex-col">
						{events.map((event) => (
							<EventRow
								key={event.id}
								state={state}
								title={event.title}
								outcome={event.outcome}
								facts={[
									event.from,
									named ? (state.devs[event.devId]?.name ?? null) : null,
								]}
								note={event.note}
								at={new Date(event.at)}
								now={now}
								{...target(event)}
							/>
						))}
					</ul>
					{hasNextPage && (
						<div className="flex justify-center pt-1">
							<Button
								variant="ghost"
								size="sm"
								disabled={isFetchingNextPage}
								onClick={() => void fetchNextPage()}
							>
								<Trans>Show older events</Trans>
							</Button>
						</div>
					)}
				</>
			)}
		</section>
	);
}
