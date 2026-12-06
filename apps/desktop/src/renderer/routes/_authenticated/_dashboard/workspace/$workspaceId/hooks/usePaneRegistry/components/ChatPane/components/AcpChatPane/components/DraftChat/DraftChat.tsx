import type { UserContent } from "@superset/chat/protocol";
import { ComposerDropZone } from "@superset/chat-ui/ComposerDropZone";
import { type ReactNode, useCallback, useMemo, useRef } from "react";
import {
	Composer,
	type ComposerHandle,
	type ComposerProps,
} from "../../../../../ChatSession/components/Composer";
import { EnvironmentSetupNotice } from "../../../../../ChatSession/components/EnvironmentSetupNotice";
import { PendingPromptsView } from "../../../../../ChatSession/components/PendingPromptsView";
import {
	WorkDrawer,
	type WorkDrawerHandle,
} from "../../../../../ChatSession/components/WorkDrawer";
import { ChatPaneActionsProvider } from "../../../../../ChatSession/providers/ChatPaneActionsProvider";

const NO_COMMANDS: never[] = [];

export function DraftChat({
	composerOptions,
	draftKey,
	getOpenFilePaths,
	isActive,
	launched,
	onOpenHistory,
	onQueue,
	queued,
	status,
	transcript,
	workspaceId,
}: {
	composerOptions?: Pick<
		ComposerProps,
		| "configOptions"
		| "currentModeId"
		| "modes"
		| "onSetConfigOption"
		| "onSetMode"
	>;
	draftKey: string;
	getOpenFilePaths?: () => ReadonlySet<string>;
	isActive: boolean;
	launched?: UserContent[];
	onOpenHistory?: () => void;
	onQueue: (content: UserContent[]) => void;
	queued: UserContent[][];
	status?: ReactNode;
	/** The chat so far, when one is known before the agent is. */
	transcript?: ReactNode;
	workspaceId: string;
}) {
	const prompts = useMemo(
		() => (launched ? [launched, ...queued] : queued),
		[launched, queued],
	);
	const composerRef = useRef<ComposerHandle>(null);
	const drawerRef = useRef<WorkDrawerHandle>(null);
	const paneRef = useRef<HTMLDivElement>(null);
	const enterDrawer = useCallback(
		(options: { actionableOnly: boolean }) =>
			drawerRef.current?.focusLast(options) ?? false,
		[],
	);

	return (
		<ChatPaneActionsProvider
			getOpenFilePaths={getOpenFilePaths}
			workspaceId={workspaceId}
		>
			<ComposerDropZone
				className="flex h-full min-h-0 w-full min-w-0 flex-col"
				ref={paneRef}
			>
				{transcript ??
					(prompts.length > 0 ? (
						<PendingPromptsView prompts={prompts} status={status} />
					) : (
						<div className="min-h-0 flex-1" />
					))}
				<EnvironmentSetupNotice
					workspaceId={workspaceId}
					onSetUp={(prompt) => composerRef.current?.insertPrompt(prompt)}
				/>
				<WorkDrawer
					onExit={(exit) =>
						composerRef.current?.returnFocus(exit === "history")
					}
					paneRef={paneRef}
					ref={drawerRef}
				/>
				<Composer
					{...composerOptions}
					availableCommands={NO_COMMANDS}
					draftKey={draftKey}
					inputRef={composerRef}
					isActive={isActive}
					promptPending={prompts.length > 0}
					onEnterDrawer={enterDrawer}
					onOpenHistory={onOpenHistory}
					onSend={(content) => onQueue(content)}
					workspaceId={workspaceId}
				/>
			</ComposerDropZone>
		</ChatPaneActionsProvider>
	);
}
