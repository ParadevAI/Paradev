import { Trans, useLingui } from "@lingui/react/macro";
import type { ChatState } from "@superset/chats-core";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { LuArrowLeft, LuLoaderCircle } from "react-icons/lu";
import type { SubscribeToSignals } from "../../../../hooks/useTriggerSignals";
import { useTriggerEvents } from "../../hooks/useTriggerEvents";
import { TriggerEventRow } from "./components/TriggerEventRow";

interface TriggerEventsProps {
	chatId: string;
	/** A trigger's id, or "tasks" for the built-in Task updates. */
	triggerId: string;
	title: string;
	/** What it listens to, in words. */
	description: string | null;
	/** Only this Dev's events; every Dev's when null. */
	devId: string | null;
	/** Each event says which Dev it went to. */
	named: boolean;
	state: ChatState;
	now: Date;
	subscribe: SubscribeToSignals;
	onBack: () => void;
	onOpenTask: (taskId: string) => void;
	onShowMessage: (messageId: string) => void;
}

/** What came in on one trigger, newest first, with the way back to the list. */
export function TriggerEvents({
	chatId,
	triggerId,
	title,
	description,
	devId,
	named,
	state,
	now,
	subscribe,
	onBack,
	onOpenTask,
	onShowMessage,
}: TriggerEventsProps) {
	const { t } = useLingui();
	const {
		events,
		isError,
		refetch,
		hasNextPage,
		isFetchingNextPage,
		fetchNextPage,
	} = useTriggerEvents({ chatId, triggerId, devId, subscribe });
	return (
		<section aria-label={title} className="flex flex-col gap-2 px-2 pb-6">
			<div className="flex items-start gap-1.5 px-1">
				<button
					type="button"
					aria-label={t({ message: "Back to triggers" })}
					onClick={onBack}
					className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
				>
					<LuArrowLeft className="size-4" />
				</button>
				<div className="flex min-w-0 flex-1 flex-col pt-1">
					<h3 title={title} className="truncate font-medium text-sm">
						{title}
					</h3>
					{description && (
						<p className="break-words text-muted-foreground text-xs">
							{description}
						</p>
					)}
				</div>
			</div>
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
				<p className="px-6 pt-8 text-center text-muted-foreground text-sm">
					<Trans>Nothing came in yet.</Trans>
				</p>
			) : (
				<>
					<ul className="flex flex-col gap-0.5">
						{events.map((event) => (
							<TriggerEventRow
								key={event.id}
								event={event}
								state={state}
								devName={named ? (state.devs[event.devId]?.name ?? null) : null}
								now={now}
								onOpenTask={onOpenTask}
								onShowMessage={onShowMessage}
							/>
						))}
					</ul>
					{hasNextPage && (
						<Button
							variant="ghost"
							size="sm"
							disabled={isFetchingNextPage}
							onClick={() => void fetchNextPage()}
							className="self-center"
						>
							<Trans>Show older events</Trans>
						</Button>
					)}
				</>
			)}
		</section>
	);
}
