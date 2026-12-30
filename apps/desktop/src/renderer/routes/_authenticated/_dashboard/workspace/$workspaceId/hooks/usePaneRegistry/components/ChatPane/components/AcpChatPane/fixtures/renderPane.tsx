import type { UserContent } from "@superset/chat/protocol";
import {
	createCollection,
	localOnlyCollectionOptions,
} from "@tanstack/react-db";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { observable } from "@trpc/server/observable";
import type { ComponentProps, ContextType } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { WorkspaceProvider } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import {
	CollectionsContext,
	type CollectionsContextType,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/CollectionsProvider";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { SandboxAccessContext } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import type { AcpChatPane } from "../AcpChatPane";

const MACHINE_ID = "machine-1";
export const WORKSPACE_ID = "workspace-1";
/** Other suites mark chats reopened in a store the whole run shares, so this one is used only here. */
export let CHAT_ID: string = crypto.randomUUID();
export function renewChatId(): void {
	CHAT_ID = crypto.randomUUID();
}

function emptyCollections(): CollectionsContextType {
	const collections = new Map<string, unknown>();
	return new Proxy(
		{ activeOrganizationId: "org-1", switchOrganization: async () => {} },
		{
			get(target, property, receiver) {
				if (typeof property === "symbol" || property in target) {
					return Reflect.get(target, property, receiver);
				}
				if (!collections.has(property)) {
					collections.set(
						property,
						createCollection(
							localOnlyCollectionOptions({
								id: `test-${property}`,
								getKey: (row: { id: string }) => row.id,
							}),
						),
					);
				}
				return collections.get(property);
			},
		},
	) as unknown as CollectionsContextType;
}

export type PaneEvents = {
	created: { sessionId: string; prompt?: UserContent[] }[];
	restored: UserContent[][][];
};

const workspace = {
	id: WORKSPACE_ID,
	hostId: MACHINE_ID,
	organizationId: "org-1",
};

export function paneTree(
	Pane: typeof AcpChatPane,
	hostUrl: string,
	props: Partial<ComponentProps<typeof AcpChatPane>>,
) {
	const events: PaneEvents = { created: [], restored: [] };
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const cloudClient = cloudTrpc.createClient({
		links: [() => () => observable(() => {})],
	});
	const tree = (
		<StoryElectronTrpcProvider
			answers={{ "codingAgents.status": () => ({ usable: true }) }}
		>
			<QueryClientProvider client={queryClient}>
				<cloudTrpc.Provider client={cloudClient} queryClient={queryClient}>
					<CollectionsContext.Provider value={emptyCollections()}>
						<LocalHostServiceContext.Provider
							value={
								{
									machineId: MACHINE_ID,
									activeHostUrl: hostUrl,
								} as NonNullable<ContextType<typeof LocalHostServiceContext>>
							}
						>
							<HostWorkspacesContext.Provider
								value={
									{
										workspaces: [workspace],
										findWorkspace: (id: string) =>
											id === WORKSPACE_ID ? workspace : undefined,
										isReady: true,
										cache: { resolveHostUrl: () => hostUrl },
									} as unknown as NonNullable<
										ContextType<typeof HostWorkspacesContext>
									>
								}
							>
								<SandboxAccessContext.Provider
									value={{
										targets: [],
										isReady: true,
										agentsToRestart: null,
										usageRefusal: null,
										wakeOpenWorkspace: async () => {},
									}}
								>
									<WorkspaceProvider
										workspace={
											{
												id: WORKSPACE_ID,
												hostId: MACHINE_ID,
												organizationId: "org-1",
												name: "workspace",
											} as never
										}
									>
										<Pane
											workspaceId={WORKSPACE_ID}
											terminalId="terminal-1"
											agent={{ id: "claude", sessionId: "harness-1" }}
											isActive
											sessionId={CHAT_ID}
											pendingPrompts={[]}
											onPendingPromptsSent={() => {}}
											onQueuePrompt={() => {}}
											onRestoreQueuedPrompts={(prompts) => {
												events.restored.push(prompts);
											}}
											onSessionCreated={(sessionId, prompt) => {
												events.created.push({ sessionId, prompt });
											}}
											onSessionInfo={() => {}}
											{...props}
										/>
									</WorkspaceProvider>
								</SandboxAccessContext.Provider>
							</HostWorkspacesContext.Provider>
						</LocalHostServiceContext.Provider>
					</CollectionsContext.Provider>
				</cloudTrpc.Provider>
			</QueryClientProvider>
		</StoryElectronTrpcProvider>
	);
	return { tree, events };
}
