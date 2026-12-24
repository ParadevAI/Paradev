import { Trans, useLingui } from "@lingui/react/macro";
import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import type { ChatState } from "@superset/chats-core";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuZap } from "react-icons/lu";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { PANEL_CHIP } from "renderer/routes/_authenticated/_dashboard/chats/constants";
import {
	describeTrigger,
	triggerProvider,
} from "../../../../utils/describeTrigger";
import { SidePanelComposer } from "../../../SidePanelComposer";
import { SidePanelHeader } from "../../../SidePanelHeader";
import type { SubscribeToSignals } from "../../hooks/useTriggerSignals";
import type { ChatTrigger } from "../../types";
import { TriggerActivity } from "../TriggerActivity";
import { TriggerMenu } from "../TriggerMenu";
import { useTriggerInstructions } from "./hooks/useTriggerInstructions";

interface TriggerPageProps {
	chatId: string;
	trigger: ChatTrigger;
	state: ChatState;
	now: Date;
	subscribe: SubscribeToSignals;
	onChanged: () => void;
	onOpenTask: (taskId: string) => void;
	onShowMessage: (messageId: string) => void;
	onOpenThread?: (threadId: string) => void;
	onTellDev?: (text: string) => void;
	onBack: () => void;
	onClose: () => void;
}

export function TriggerPage({
	chatId,
	trigger,
	state,
	now,
	subscribe,
	onChanged,
	onOpenTask,
	onShowMessage,
	onOpenThread,
	onTellDev,
	onBack,
	onClose,
}: TriggerPageProps) {
	const { t } = useLingui();
	const { id, title, devId, enabled, source, more, labels, canChange } =
		trigger;
	const dev = state.devs[devId];
	const devName = dev?.name ?? "Dev";
	const { instructions, hasLoadError, reload } = useTriggerInstructions({
		chatId,
		devId,
		triggerId: id,
		canRead: canChange || dev?.kind === "group",
		subscribe,
	});
	const SourceIcon = (source && triggerProvider(source.kind)?.icon) ?? LuZap;
	return (
		<>
			<SidePanelHeader
				parent={<Trans>Triggers</Trans>}
				title={title}
				onParent={onBack}
				onClose={onClose}
			>
				{canChange && <TriggerMenu trigger={trigger} onSettled={onChanged} />}
			</SidePanelHeader>
			<div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6">
				<h2 className="break-words font-semibold text-xl tracking-[-0.01em]">
					{title}
				</h2>
				<div className="mt-3 flex flex-wrap gap-1.5">
					<span className={PANEL_CHIP}>
						<span
							aria-hidden="true"
							className={cn(
								"size-2 rounded-full",
								enabled ? "bg-success" : "bg-muted-foreground/60",
							)}
						/>
						{enabled ? (
							<Trans context="trigger status">On</Trans>
						) : (
							<Trans context="trigger status">Paused</Trans>
						)}
					</span>
					{source && (
						<span className={PANEL_CHIP}>
							<SourceIcon aria-hidden="true" className="size-3.5 shrink-0" />
							<span className="truncate">
								{[describeTrigger(source, labels), source.account]
									.filter(Boolean)
									.join(" · ")}
							</span>
						</span>
					)}
					{more > 0 && (
						<span className={PANEL_CHIP}>
							{t({ message: `+${more} more` })}
						</span>
					)}
					<span className={PANEL_CHIP}>
						<DevFace devId={devId} size={16} className="shrink-0" />
						<span className="truncate">{devName}</span>
					</span>
				</div>
				{hasLoadError && !instructions && (
					<div className="mt-4 flex items-center gap-2 text-muted-foreground text-sm">
						<Trans>Couldn't load the instructions.</Trans>
						<Button variant="outline" size="sm" onClick={reload}>
							<Trans>Try again</Trans>
						</Button>
					</div>
				)}
				{instructions && (
					<div className="mt-4 select-text text-sm [&_p]:my-1 [&_p]:whitespace-pre-line">
						<ChatMarkdown>{instructions}</ChatMarkdown>
					</div>
				)}
				<div className="mt-8">
					<TriggerActivity
						chatId={chatId}
						triggerId={id}
						devId={null}
						named={false}
						today={trigger.today}
						state={state}
						now={now}
						subscribe={subscribe}
						onOpenTask={onOpenTask}
						onShowMessage={onShowMessage}
						onOpenThread={onOpenThread}
					/>
				</div>
			</div>
			{onTellDev && (
				<div className="shrink-0 px-4 pb-4">
					<SidePanelComposer
						placeholder={t({
							message: `Tell ${devName} to change this trigger`,
						})}
						sendLabel={t({ message: "Send" })}
						onSend={(text) => {
							onTellDev(t({ message: `Trigger “${title}”: ${text}` }));
							return true;
						}}
					/>
				</div>
			)}
		</>
	);
}
