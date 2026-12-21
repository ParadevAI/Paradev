import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = join(import.meta.dir, "../../..");
const DESKTOP = "apps/desktop/src/renderer";
const AUTHENTICATED = `${DESKTOP}/routes/_authenticated`;
const DASHBOARD = `${AUTHENTICATED}/_dashboard`;
const PANES = `${DASHBOARD}/workspace/$workspaceId/hooks/usePaneRegistry/components`;
const MASK = "ph-mask";
const BLOCK = "ph-no-capture";

const CONTENT_SURFACES: [file: string, marker: string][] = [
	[`${PANES}/ChatSession/components/Transcript/Transcript.tsx`, MASK],
	[
		`${PANES}/ChatSession/components/WorkDrawer/components/QueuedPromptRow/QueuedPromptRow.tsx`,
		MASK,
	],
	[
		`${PANES}/ChatSession/components/WorkDrawer/components/QueuedPromptRow/components/PromptPreview/PromptPreview.tsx`,
		MASK,
	],
	[`${DASHBOARD}/chats/$chatId/components/ChatThread/ChatThread.tsx`, MASK],
	[`${DASHBOARD}/chats/$chatId/components/TurnBlocks/TurnBlocks.tsx`, MASK],
	[
		`${DASHBOARD}/chats/components/ChatsSidebar/components/ChatListRow/ChatListRow.tsx`,
		MASK,
	],
	[
		`${DASHBOARD}/automations/runs/components/RunPayloadPanel/RunPayloadPanel.tsx`,
		MASK,
	],
	[
		`${PANES}/FilePane/registry/views/MarkdownPreviewView/MarkdownPreviewView.tsx`,
		BLOCK,
	],
	[
		`${AUTHENTICATED}/components/EnvironmentView/components/EnvironmentVariables/components/EnvironmentVariablesList/components/SecretRow/SecretRow.tsx`,
		BLOCK,
	],
	[
		`${AUTHENTICATED}/components/AgentAccounts/components/ChatgptSignInDialog/ChatgptSignInDialog.tsx`,
		BLOCK,
	],
	[
		`${AUTHENTICATED}/components/CloudOnboardingModal/components/AgentAccountStep/components/DeviceCodePanel/DeviceCodePanel.tsx`,
		BLOCK,
	],
	[
		"apps/web/src/app/cli/auth/code/components/CliAuthCodeDisplay/CliAuthCodeDisplay.tsx",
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
