import {
	copiedTurnCount,
	deriveChildrenByParent,
	derivePendingApprovals,
	deriveTimeline,
	type OutboxEntry,
	runningTurnId,
	type SessionSnapshot,
} from "@superset/chat/core";
import { MessageScroller } from "@superset/chat-ui/MessageScroller";
import type { AppRouter } from "@superset/host-service/trpc";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { type ReactNode, useMemo, useState } from "react";
import type { UseHostWorkspacesResult } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { fn } from "storybook/test";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import { TurnFailureActionsProvider } from "../../providers/TurnFailureActionsProvider";
import { OptionalQuestions } from "../SessionView/components/OptionalQuestions";
import { SideChatCopyRow } from "../SessionView/components/SideChatCopyRow";
import {
	STORY_SESSION_ID,
	STORY_WORKSPACE_ID,
	STORY_WORKTREE,
	storyImageBase64,
} from "./fixtures";
import { NestedItemsProvider } from "./providers/NestedItemsProvider";
import { SessionModeProvider } from "./providers/SessionModeProvider";
import { TranscriptPluginsProvider } from "./providers/TranscriptPluginsProvider";
import { Transcript } from "./Transcript";

export type StoryWorkspaceAnswers = Record<string, (input: unknown) => unknown>;

/** Answers the named host procedures; every other call stays pending. */
function answeringLink(answers: StoryWorkspaceAnswers): TRPCLink<AppRouter> {
	return () =>
		({ op }) =>
			observable((observer) => {
				const answer = answers[op.path];
				if (!answer) return;
				try {
					observer.next({ result: { type: "data", data: answer(op.input) } });
					observer.complete();
				} catch (error) {
					observer.error(TRPCClientError.from(error as Error));
				}
			});
}

const NO_HOST_WORKSPACES = {
	workspaces: [],
	archivedWorkspaces: [],
	findWorkspace: () => undefined,
	isReady: true,
	hostsSettled: true,
	cache: {},
} as unknown as UseHostWorkspacesResult;

const LOCAL_HOST = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: "story-organization",
	activeOrganizationName: "Acme",
	hostServiceStatus: "stopped" as const,
	waitForHostReady: async () => null,
};

/**
 * No host is running: the workspace is not found, so nothing opens a socket.
 * Answers the named host procedures; every other call stays pending.
 */
export function StoryWorkspaceTrpcProvider({
	answers = {},
	children,
}: {
	answers?: StoryWorkspaceAnswers;
	children: ReactNode;
}) {
	const [queryClient] = useState(() => {
		const client = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		client.setQueryData(["relay-endpoint"], {
			url: "wss://relay.example.test",
		});
		client.setQueryDefaults(["relay-endpoint"], {
			staleTime: Number.POSITIVE_INFINITY,
		});
		return client;
	});
	const [client] = useState(() =>
		workspaceTrpc.createClient({ links: [answeringLink(answers)] }),
	);
	return (
		<QueryClientProvider client={queryClient}>
			<workspaceTrpc.Provider client={client} queryClient={queryClient}>
				<LocalHostServiceContext.Provider value={LOCAL_HOST}>
					<HostWorkspacesContext.Provider value={NO_HOST_WORKSPACES}>
						{children}
					</HostWorkspacesContext.Provider>
				</LocalHostServiceContext.Provider>
			</workspaceTrpc.Provider>
		</QueryClientProvider>
	);
}

const NO_OUTBOX: OutboxEntry[] = [];

/** The worktree and the bytes of any image a row asks for. */
export const STORY_HOST_FILES: StoryWorkspaceAnswers = {
	"workspace.get": () => ({
		id: STORY_WORKSPACE_ID,
		worktreePath: STORY_WORKTREE,
	}),
	"filesystem.readFile": (input) => {
		const { absolutePath } = input as { absolutePath: string };
		return {
			kind: "bytes",
			content: storyImageBase64(absolutePath),
			byteLength: 2048,
			exceededLimit: false,
			revision: "story",
		};
	},
};

/** The real Transcript with the providers SessionView gives it. */
export function TranscriptStage({
	continueTask = fn(),
	snapshot,
	outbox = NO_OUTBOX,
	hasOlder = false,
	copiedPrompts = 0,
	width,
	height = 720,
	answers = STORY_HOST_FILES,
}: {
	answers?: StoryWorkspaceAnswers;
	continueTask?: () => void;
	snapshot: SessionSnapshot;
	outbox?: OutboxEntry[];
	hasOlder?: boolean;
	/** Shows the chat as a side chat that copied this many prompts. */
	copiedPrompts?: number;
	width?: number;
	height?: number;
}) {
	const groups = useMemo(
		() =>
			deriveTimeline(snapshot, {
				nestChildItems: true,
				harness: snapshot.session?.harness,
			}),
		[snapshot],
	);
	const [showsCopied, setShowsCopied] = useState(false);
	const shownGroups =
		copiedPrompts > 0 && !showsCopied
			? groups.slice(copiedTurnCount(groups, copiedPrompts))
			: groups;
	const childrenByParent = useMemo(
		() => deriveChildrenByParent(snapshot),
		[snapshot],
	);
	const approvals = useMemo(() => derivePendingApprovals(snapshot), [snapshot]);
	const [selectedQuestionId, selectQuestion] = useState<string | null>(null);
	const nestedItems = useMemo(
		() => ({
			snapshot,
			childrenByParent,
			requestItemBodies: fn(),
			respondToApproval: fn(),
			openSubagent: fn(),
			moveToBackground: fn(),
		}),
		[snapshot, childrenByParent],
	);
	return (
		<StoryWorkspaceTrpcProvider answers={answers}>
			<ChatPaneActionsProvider
				openQuestion={selectQuestion}
				sessionId={STORY_SESSION_ID}
				workspaceId={STORY_WORKSPACE_ID}
				worktreePath={STORY_WORKTREE}
				openFile={fn()}
				openDiff={fn()}
				openPage={fn()}
				openLink={fn(() => true)}
			>
				<div
					className="flex min-h-0 flex-col overflow-hidden border border-border"
					data-testid="chat-pane"
					style={{ width: width ?? "100%", height }}
				>
					<MessageScroller.Provider
						autoScroll
						defaultScrollPosition="end"
						scrollEdgeThreshold={24}
						scrollPreviousItemPeek={0}
					>
						<div className="@container relative flex min-h-0 flex-1">
							<SessionModeProvider value={snapshot.session?.modeId}>
								<TranscriptPluginsProvider value={[]}>
									<NestedItemsProvider value={nestedItems}>
										<TurnFailureActionsProvider
											value={{
												blocked: false,
												continueTask,
												changeModel: fn(),
												dismissed: new Set(),
												setDismissed: fn(),
											}}
										>
											<Transcript
												approvals={approvals}
												groups={shownGroups}
												leadOpen={showsCopied}
												lead={
													copiedPrompts > 0 ? (
														<SideChatCopyRow
															expanded={showsCopied}
															onToggle={() => setShowsCopied((shown) => !shown)}
															title="Tidy the settings page"
														/>
													) : undefined
												}
												hasOlder={hasOlder}
												isActive
												onFork={fn()}
												onLoadOlder={async () => false}
												onQuote={fn()}
												onRequestItemBodies={fn()}
												onRespond={fn()}
												outbox={outbox}
												sessionId={STORY_SESSION_ID}
												snapshot={snapshot}
											/>
										</TurnFailureActionsProvider>
									</NestedItemsProvider>
								</TranscriptPluginsProvider>
							</SessionModeProvider>
						</div>
					</MessageScroller.Provider>
					<OptionalQuestions
						approvals={approvals}
						items={snapshot.items}
						activeTurnId={runningTurnId(snapshot.turns)}
						onRespond={fn()}
						selectedId={selectedQuestionId}
						onSelect={selectQuestion}
					/>
				</div>
			</ChatPaneActionsProvider>
		</StoryWorkspaceTrpcProvider>
	);
}
