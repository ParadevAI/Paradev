const CHAT_PANE =
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components";

/** Component folders that cannot have a story yet, with the blocker. */
export const NO_STORY_ALLOWED: Record<string, string> = {
	[`${CHAT_PANE}/ChatSession/components/SessionView`]:
		"Needs a live SessionClient from useChatSession. Stories have no host-service chat session.",
	[`${CHAT_PANE}/ChatPane/components/AcpChatPane`]:
		"Starts and watches a host-service ACP session (useChatSessionLiveness, useHostServiceInfo). Stories have no host-service.",
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/chats/components/ChatsStoreBridge":
		"Renders no UI. It runs the chats store for the active organization.",
	"packages/chat-ui/src/components/PromptInput/components/CodeFencePlugin":
		"A Lexical plugin with no UI. The PromptInput stories show its result.",
};

const MOBILE_AUTHENTICATED = "apps/mobile/screens/(authenticated)";
const MOBILE_WORKSPACE = `${MOBILE_AUTHENTICATED}/workspace/[id]`;

/** Mobile component folders that cannot have a story, with the blocker. */
export const MOBILE_NO_STORY_ALLOWED: Record<string, string> = {
	"apps/mobile/components/RowLink":
		"Renders no UI. It returns its children on native.",
	"apps/mobile/screens/RootLayout":
		"The app root: providers, the auth session and the router stack.",
	"apps/mobile/screens/RootLayout/components/PostHogUserIdentifier":
		"Renders no UI.",
	"apps/mobile/screens/RootLayout/components/VersionGate":
		"Reads the version gate and over-the-air updates. UpdateRequiredScreen, the UI it shows, has stories.",
	"apps/mobile/screens/(auth)/sign-in/components/EmailSignInLink":
		"Its press signs in against the API.",
	"apps/mobile/screens/(auth)/sign-in/components/DevSignInOptions":
		"Signs in with the development token as soon as it mounts. DevSignInButtons has stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/HomeListItemView`]:
		"Picks a row for a list item and needs Home's host and cloud data. The rows it draws have their own stories or entries.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/HomeListItemView/components/HostListRow`]:
		"Passes host data to WorkspaceRow, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/HomeListItemView/components/ProjectGroupMenu`]:
		"A native Link.Menu, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/HomeListItemView/components/ProjectHeaderMenu`]:
		"A native Link.Menu, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/CloudWorkspaceRow`]:
		"Its Link.Menu needs the router. WorkspaceRowFrame, WorkspaceStatus and CloudStateGlyph have stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/CloudWorkspaceRow/components/ArchivedCloudRowMenu`]:
		"A native Link.Menu, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/CloudWorkspaceRow/components/CloudWorkspaceRowMenu`]:
		"A native Link.Menu, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/CloudWorkspaceRow/components/UnarchiveButton`]:
		"Reads the auth session, and its press unarchives through the API.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/WorkspaceRow`]:
		"Its Link.Menu needs the router. WorkspaceRowFrame, WorkspaceStatus and SessionMarks have stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/WorkspaceRow/components/WorkspaceRowMenu`]:
		"A native Link.Menu, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/MarkdownWarmup`]:
		"Renders no visible UI. It draws one hidden message.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/OrganizationHeaderButton`]:
		"Renders into HeaderToolbar, which needs the router. OrganizationAvatar has stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/HostOfflineView`]:
		"Reads host presence. HostOfflineNotice, HostSetupSteps and HostPresenceUnknownView have stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/HostOfflineView/components/HostSetupPendingView`]:
		"Polls host presence while the screen has focus. HostSetupSteps has stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/NewChatWidget`]:
		"Needs hosts, projects, agents and the native composer overlay.",
	[`${MOBILE_AUTHENTICATED}/(home)/home/components/ScopeBar/components/CloudFilterChips`]:
		"Reads the auth session. Chip has stories.",
	[`${MOBILE_AUTHENTICATED}/(home)/search/components/SearchBar`]:
		"Renders a Stack.Screen header, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/components/AgentOptionsScreen`]:
		"Renders Stack.Screen and reads the host's model catalog. AgentOptionsList has stories.",
	[`${MOBILE_AUTHENTICATED}/components/AgentPermissionsScreen`]:
		"Renders HeaderToolbar and reads the route. ModeRow has stories.",
	[`${MOBILE_AUTHENTICATED}/components/ModelGroupScreen`]:
		"Renders Stack.Screen and reads the host's model catalog. OptionRow has stories.",
	[`${MOBILE_AUTHENTICATED}/components/ToolbarAnchor`]:
		"Renders no visible UI. It is a one-point anchor under the header.",
	[`${MOBILE_AUTHENTICATED}/components/ShareAccess/ShareAccessSheet`]:
		"Renders HeaderToolbar, which needs the router. ShareAccessContent has stories.",
	[`${MOBILE_AUTHENTICATED}/components/ShareAccess/ShareGeneralAccessSheet`]:
		"Renders Stack.Screen. GeneralAccessOptions has stories.",
	[`${MOBILE_AUTHENTICATED}/components/ShareAccess/ShareGranteeSheet`]:
		"Renders Stack.Screen. GranteeAccessList has stories.",
	[`${MOBILE_AUTHENTICATED}/components/ShareAccess/ShareInviteScreen`]:
		"Renders Stack.Screen. InviteSuggestions has stories.",
	[`${MOBILE_AUTHENTICATED}/components/ShareAccess/ShareInviteScreen/components/InviteSearchBar`]:
		"A native Stack.SearchBar, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/pages/components/PageRow`]:
		"Its Link.Menu needs the router. PageRowContent has stories.",
	[`${MOBILE_AUTHENTICATED}/pages/components/PageRow/components/PageRowMenu`]:
		"A native Link.Menu, which needs the router.",
	[`${MOBILE_AUTHENTICATED}/pages/[slug]/components/PageFrame`]:
		"A WebView of a published page, which is a network request.",
	[`${MOBILE_AUTHENTICATED}/pages/[slug]/components/PagePresence`]:
		"Holds a live presence socket. PresenceAvatars has stories.",
	[`${MOBILE_AUTHENTICATED}/settings/environments/new/components/EnvironmentLimitNotice`]:
		"Reads the plan and the auth session. SetupNotice has stories.",
	[`${MOBILE_AUTHENTICATED}/settings/environments/new/components/NewEnvironmentFlow`]:
		"Needs the router and tRPC. InstallGithubApp and PickRepositories show its steps.",
	[`${MOBILE_AUTHENTICATED}/voice/VoiceEntryScreen`]:
		"Renders no UI. It starts a voice session and leaves.",
	[`${MOBILE_AUTHENTICATED}/voice/VoiceLayer`]:
		"Holds the live voice session and reads the route. VoiceDock has stories.",
	[`${MOBILE_WORKSPACE}/WorkspaceScreen`]:
		"Needs the router, a host and its sessions. The states it shows have stories.",
	[`${MOBILE_WORKSPACE}/WorkspaceScreen/components/BoxOutOfMemoryBanner`]:
		"Reads live box pressure and the router. OutOfMemoryNotice has stories.",
	[`${MOBILE_WORKSPACE}/WorkspaceScreen/components/ChatPane`]:
		"Checks and resumes a live chat on a host. StoredChatView shows the transcript states.",
	[`${MOBILE_WORKSPACE}/WorkspaceScreen/components/WorkspaceHeaderToolbar`]:
		"Renders into HeaderToolbar, which needs the router.",
	[`${MOBILE_WORKSPACE}/actions/components/WorkspaceMachine`]:
		"Reads the plan's machine sizes and the router. MachineActions has stories.",
	[`${MOBILE_WORKSPACE}/actions/components/WorkspacePages`]:
		"Reads the pages list. PageCard has stories.",
	[`${MOBILE_WORKSPACE}/actions/components/WorkspacePullRequests`]:
		"Reads the host's pull requests. PullRequestLinks has stories.",
	[`${MOBILE_WORKSPACE}/commits/components/AuthorAvatar`]:
		"Reads the organization's members. AuthorAvatarImage has stories.",
	[`${MOBILE_WORKSPACE}/components/ChatSessionView`]:
		"Needs a live chat session client. StoredChatView and WorkspaceWaitState show the same transcript and loading states.",
	[`${MOBILE_WORKSPACE}/components/ChatSessionView/components/ChatRecovery`]:
		"Picks a notice from a live chat session. TurnFailureNotice and UsageLimitNotice have stories.",
	[`${MOBILE_WORKSPACE}/components/ChatSessionView/components/ScrollToBottom`]:
		"Shows only after a scroll away from the end. ScrollToBottomButton has stories.",
	[`${MOBILE_WORKSPACE}/components/ChatSessionView/components/RevealEditedMessage`]:
		"Renders no UI.",
	[`${MOBILE_WORKSPACE}/components/ChatSessionView/components/StickToBottom`]:
		"Renders no UI.",
	[`${MOBILE_WORKSPACE}/components/ChatRowView/components/UserMessageBubble/components/AutomationName`]:
		"Reads the auth session and the automation's runs. UserMessageBubble shows its fallback.",
	[`${MOBILE_WORKSPACE}/components/CloudWorkspaceProvisioningState/components/ArchiveWorkspaceButton`]:
		"Its press archives the workspace through the API.",
	[`${MOBILE_WORKSPACE}/components/CloudWorkspaceProvisioningState/components/CloudWorkspaceFailedState`]:
		"Its buttons restart and archive a workspace through the API. Frame, Heading and BranchLine have stories.",
	[`${MOBILE_WORKSPACE}/components/CloudWorkspaceProvisioningState/components/CloudWorkspaceFilesGoneState`]:
		"Its buttons create and archive a workspace through the API. Frame, Heading and BranchLine have stories.",
	[`${MOBILE_WORKSPACE}/components/CloudWorkspaceProvisioningState/components/CloudWorkspaceOutOfMemoryState`]:
		"Reads the plan's machine sizes and the router. OutOfMemoryView has stories.",
	[`${MOBILE_WORKSPACE}/components/LoadClockProvider`]:
		"Renders no UI. It gives the wait views the time the open started.",
	[`${MOBILE_WORKSPACE}/components/TerminalComposer`]:
		"Draws the native composer in a window overlay and uploads attachments. The composer's parts have stories.",
	[`${MOBILE_WORKSPACE}/components/WorkspaceWaitState/components/DelayedWait`]:
		"Its delay needs the load clock. WorkspaceWaitState, which gives it one, has stories.",
	[`${MOBILE_WORKSPACE}/components/TerminalWebView`]:
		"A WebView with a live terminal socket to a host.",
	[`${MOBILE_WORKSPACE}/files-changed/components/AnimatedCellContainer`]:
		"Renders no UI of its own. It is a FlashList cell container.",
	[`${MOBILE_WORKSPACE}/files-changed/components/ReviewOverlay`]:
		"Renders into HeaderToolbar, which needs the router.",
	[`${MOBILE_WORKSPACE}/pull-requests/components/RowDiffstat`]:
		"Reads the diffstat from GitHub. Diffstat has stories.",
	[`${MOBILE_WORKSPACE}/pull-request/[pullRequestId]/components/CheckDetailSheet`]:
		"Renders Stack.Screen. CheckDetail has stories.",
	[`${MOBILE_WORKSPACE}/pull-request/[pullRequestId]/components/ChecksSheet`]:
		"Renders Stack.Screen. ChecksList has stories.",
	[`${MOBILE_WORKSPACE}/pull-request/[pullRequestId]/components/PullRequestSheetState`]:
		"Renders Stack.Screen. HostReadState has stories.",
	[`${MOBILE_WORKSPACE}/pull-request/[pullRequestId]/components/ReviewersSheet`]:
		"Renders Stack.Screen. ReviewersList has stories.",
};
