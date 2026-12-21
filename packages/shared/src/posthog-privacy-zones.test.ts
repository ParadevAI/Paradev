import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = join(import.meta.dir, "../../..");
const DESKTOP = "apps/desktop/src/renderer";
const AUTHENTICATED = `${DESKTOP}/routes/_authenticated`;
const DASHBOARD = `${AUTHENTICATED}/_dashboard`;
const MASK = "{...recordingMaskProps}";
const BLOCK = "ph-no-capture";

const CONTENT_SURFACES: [file: string, marker: string][] = [
	[
		"packages/panes/src/react/components/Workspace/components/Tab/components/Pane/components/PaneContent/PaneContent.tsx",
		MASK,
	],
	[
		"packages/panes/src/react/components/Workspace/components/TabBar/components/TabItem/TabItem.tsx",
		"isReportedByPane ? recordingMaskProps",
	],
	["packages/chat-ui/src/components/PromptInput/PromptInput.tsx", MASK],
	[
		`${DASHBOARD}/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatPaneTitle/ChatPaneTitle.tsx`,
		MASK,
	],
	[
		`${DASHBOARD}/workspace/$workspaceId/hooks/usePaneRegistry/components/TerminalPane/components/TerminalSessionDropdown/TerminalSessionDropdown.tsx`,
		MASK,
	],
	[`${AUTHENTICATED}/components/CommandTerminal/CommandTerminal.tsx`, MASK],
	[
		`${DESKTOP}/lib/terminal/terminal-parking.ts`,
		"setAttribute(RECORDING_MASK_ATTRIBUTE",
	],
	[`${DESKTOP}/components/MarkdownRenderer/MarkdownRenderer.tsx`, MASK],
	[`${DESKTOP}/components/MarkdownEditor/MarkdownEditor.tsx`, BLOCK],
	[`${AUTHENTICATED}/components/CodeEditor/CodeEditor.tsx`, BLOCK],
	[`${DESKTOP}/components/CommentBody/CommentBody.tsx`, MASK],
	[`${DASHBOARD}/chats/$chatId/components/ChatScreen/ChatScreen.tsx`, MASK],
	[`${DASHBOARD}/components/PageViewer/PageViewer.tsx`, MASK],
	[
		`${AUTHENTICATED}/components/EnvironmentView/components/EnvironmentVariables/EnvironmentVariables.tsx`,
		MASK,
	],
	[
		`${AUTHENTICATED}/components/CloudOnboardingModal/components/AgentAccountStep/components/DeviceCodePanel/DeviceCodePanel.tsx`,
		MASK,
	],
	[
		"apps/web/src/app/page/[slug]/components/PageCommentsFrame/PageCommentsFrame.tsx",
		MASK,
	],
	[
		"apps/web/src/app/page/[slug]/components/PublicPageView/PublicPageView.tsx",
		BLOCK,
	],
];

test("each content surface keeps its recording mask", () => {
	const unmarked = CONTENT_SURFACES.filter(
		([file, marker]) =>
			!readFileSync(join(REPO_ROOT, file), "utf8").includes(marker),
	).map(([file]) => file);

	expect(unmarked).toEqual([]);
});
