import { Trans, useLingui } from "@lingui/react/macro";
import type { ChatState, Dev } from "@superset/chats-core";
import { errorMessage } from "@superset/i18n/errors";
import type { RouterOutputs } from "@superset/trpc";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useState } from "react";
import { LuLoaderCircle } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { describeTrigger } from "../../../../utils/describeTrigger";
import type { SubscribeToSignals } from "../../hooks/useTriggerSignals";
import { RemoveTriggerDialog } from "./components/RemoveTriggerDialog";
import { TaskUpdatesRow } from "./components/TaskUpdatesRow";
import { TriggerEvents } from "./components/TriggerEvents";
import { TriggerRow } from "./components/TriggerRow";

/** The id the API gives the built-in Task updates. */
const TASK_UPDATES = "tasks";

export type ChatTriggers =
	RouterOutputs["chats"]["devAutomations"]["listForChat"];
export type ChatTrigger = ChatTriggers["triggers"][number];

interface ChatTriggersPageProps {
	chatId: string;
	state: ChatState;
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
	now: Date;
	subscribe: SubscribeToSignals;
	onOpenTask: (taskId: string) => void;
	onShowMessage: (messageId: string) => void;
	onManageAccounts: () => void;
}

/**
 * What wakes the chat's Devs on its own, with what came in today; a row opens its events. There is no way to add a
 * trigger here: a person asks a Dev in the chat. A Dev's owner can pause, resume and remove.
 */
export function ChatTriggersPage({
	chatId,
	state,
	list,
	hasLoadError,
	onReload,
	devs,
	scope,
	devName,
	now,
	subscribe,
	onOpenTask,
	onShowMessage,
	onManageAccounts,
}: ChatTriggersPageProps) {
	const { t } = useLingui();
	const [openId, setOpenId] = useState<string | null>(null);
	const [removing, setRemoving] = useState<ChatTrigger | null>(null);
	const settled = {
		onSettled: onReload,
		onError: (error: unknown) => {
			toast.error(
				errorMessage(error, t({ message: "Couldn't change the trigger" })),
			);
		},
	};
	const pause = cloudTrpc.chats.devAutomations.pause.useMutation(settled);
	const resume = cloudTrpc.chats.devAutomations.resume.useMutation(settled);
	const remove = cloudTrpc.chats.devAutomations.delete.useMutation(settled);
	const busyId = [pause, resume, remove].find((change) => change.isPending)
		?.variables?.id;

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

	const named = devs.length > 1;
	const isShown = ({ devId }: { devId: string }) =>
		scope === null ? devs.some(({ id }) => id === devId) : devId === scope;
	const triggers = list.triggers.filter(isShown);
	const commentsToday = list.taskUpdates
		.filter(isShown)
		.reduce((sum, { today }) => sum + today, 0);
	const opened = triggers.find(({ id }) => id === openId);
	const events = {
		chatId,
		state,
		now,
		subscribe,
		onBack: () => setOpenId(null),
		onOpenTask,
		onShowMessage,
	};

	if (openId === TASK_UPDATES) {
		return (
			<TriggerEvents
				{...events}
				triggerId={TASK_UPDATES}
				title={t({ message: "Task updates" })}
				description={t({ message: "Comments on tasks" })}
				devId={scope}
				named={named && scope === null}
			/>
		);
	}
	if (opened) {
		return (
			<TriggerEvents
				{...events}
				key={opened.id}
				triggerId={opened.id}
				title={opened.title}
				description={
					opened.source && describeTrigger(opened.source, opened.labels)
				}
				devId={null}
				named={false}
			/>
		);
	}

	const onlyDevName = devs[0]?.name;
	return (
		<>
			<p className="px-4 text-muted-foreground text-xs">
				{named || !onlyDevName ? (
					<Trans>Events go to the Dev that owns the trigger.</Trans>
				) : (
					<Trans>
						Events go to {onlyDevName}. It messages you only when someone's
						needed.
					</Trans>
				)}
			</p>
			{triggers.length === 0 && (
				<div className="flex flex-col gap-1 px-4">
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
			<ul className="flex flex-col gap-0.5 px-2">
				{triggers.map((trigger) => (
					<TriggerRow
						key={trigger.id}
						trigger={trigger}
						devName={
							named
								? (devs.find(({ id }) => id === trigger.devId)?.name ?? null)
								: null
						}
						isBusy={trigger.id === busyId}
						onOpen={() => setOpenId(trigger.id)}
						onPause={() => pause.mutate({ id: trigger.id })}
						onResume={() => resume.mutate({ id: trigger.id })}
						onRemove={() => setRemoving(trigger)}
					/>
				))}
				<TaskUpdatesRow
					today={commentsToday}
					onOpen={() => setOpenId(TASK_UPDATES)}
				/>
			</ul>
			<p className="px-4 pb-6 text-muted-foreground text-xs">
				<Trans>Triggers run on accounts you connect.</Trans>{" "}
				<button
					type="button"
					onClick={onManageAccounts}
					className="font-medium text-foreground underline-offset-2 hover:underline"
				>
					<Trans>Manage connected accounts</Trans>
				</button>
			</p>
			<RemoveTriggerDialog
				name={removing?.title ?? null}
				onCancel={() => setRemoving(null)}
				onConfirm={() => {
					if (removing) remove.mutate({ id: removing.id });
					setRemoving(null);
				}}
			/>
		</>
	);
}
