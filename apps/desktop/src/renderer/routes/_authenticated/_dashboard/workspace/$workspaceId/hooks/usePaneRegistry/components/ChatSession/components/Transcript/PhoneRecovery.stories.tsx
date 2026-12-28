import type { Meta, StoryObj } from "@storybook/react-vite";
import { presetForAcpHarness } from "@superset/chat/core";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import type { ChatPaneData } from "../../../../../../types";
import type { ListedChatSession } from "../../../../../useReconcileAgentTabs/utils/chatConversations";
import { reconcileAgentTabs } from "../../../../../useReconcileAgentTabs/utils/reconcileAgentTabs";
import { TranscriptStage } from "./fixtureProviders";
import { ChatScript } from "./fixtures";

const failed: ListedChatSession = {
	sessionId: "original",
	harness: "codex-acp",
	harnessSessionId: "branch-review",
	title: "Review the release branch",
	updatedAt: 100,
	live: true,
	terminalId: null,
};

const chat = new ChatScript();
chat.turn("failed", { kind: "auth", message: "Authentication required" });
chat.user("Check the release branch against main.");
const before = chat.snapshot();
chat.turn();
chat.agent("The release branch is up to date.");
const after = chat.snapshot();

function PhoneRecovery({ sessions }: { sessions: ListedChatSession[] }) {
	const [continued, setContinued] = useState(false);
	const options = {
		linked: [],
		openedEmpty: false,
		presetFor: presetForAcpHarness,
		hiding: {
			isChatClosedHere: () => false,
			isChatTerminalHidden: () => false,
			isTerminalHidden: () => false,
			isChatReopenedHere: () => false,
		},
	};
	const [initial] = useState(
		() =>
			reconcileAgentTabs({
				...options,
				openedEmpty: true,
				main: { version: 1, activeTabId: null, tabs: [] },
				chats: [failed],
			}).main,
	);
	const { main } = reconcileAgentTabs({
		...options,
		main: initial,
		chats: continued ? sessions : [failed],
	});
	const tab = main.tabs.find((t) => t.id === main.activeTabId);
	const pane = tab?.panes[tab.activePaneId ?? ""];
	const id = (pane?.data as ChatPaneData | undefined)?.sessionId;
	return (
		<div className="mx-auto max-w-3xl">
			<div className="flex items-center gap-2 border-b p-3">
				{main.tabs.map((t) => (
					<span key={t.id} className="rounded bg-muted px-3 py-1 text-sm">
						{failed.title}
					</span>
				))}
				<Button
					className="ml-auto"
					size="sm"
					variant="outline"
					disabled={continued}
					onClick={() => setContinued(true)}
				>
					Continue on phone
				</Button>
			</div>
			<TranscriptStage
				key={id}
				snapshot={id === "resumed" ? after : before}
				height={420}
			/>
		</div>
	);
}

const meta = {
	component: PhoneRecovery,
	args: {
		sessions: [
			{ ...failed, live: false, closedAt: 210 },
			{
				...failed,
				sessionId: "resumed",
				terminalId: failed.sessionId,
				updatedAt: 200,
			},
		],
	},
} satisfies Meta<typeof PhoneRecovery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ResumedOnPhone: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("alert");
		await userEvent.click(
			canvas.getByRole("button", { name: "Continue on phone" }),
		);
		await canvas.findByText(/release branch is up to date/);
		await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
		await expect(canvas.getAllByText("Review the release branch")).toHaveLength(
			1,
		);
	},
};
