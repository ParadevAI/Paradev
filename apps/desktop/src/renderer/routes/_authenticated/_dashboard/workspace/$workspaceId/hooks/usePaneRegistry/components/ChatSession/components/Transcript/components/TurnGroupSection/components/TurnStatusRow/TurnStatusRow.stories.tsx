import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { SandboxAccessContext } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import { fn } from "storybook/test";
import { ChatPaneActionsProvider } from "../../../../../../providers/ChatPaneActionsProvider";
import { TurnFailureActionsProvider } from "../../../../../../providers/TurnFailureActionsProvider";
import { LONG_WORD } from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../ToolCallRow/storyChecks";
import { TurnStatusRow } from "./TurnStatusRow";

const sandboxAccess: ComponentProps<
	typeof SandboxAccessContext.Provider
>["value"] = {
	targets: [
		{
			workspaceId: "workspace-1",
			organizationId: "organization-1",
			url: "https://sandbox.example.com",
			desktopUrl: null,
		},
	],
	isReady: true,
	agentsToRestart: null,
	usageRefusal: null,
	wakeOpenWorkspace: async () => {},
};

const meta = {
	component: TurnStatusRow,
	decorators: [
		paneDecorator,
		(Story) => (
			<TurnFailureActionsProvider
				value={{
					blocked: false,
					continueTask: fn(),
					changeModel: fn(),
					dismissed: new Set(),
					setDismissed: fn(),
				}}
			>
				<ChatPaneActionsProvider workspaceId="workspace-1">
					<Story />
				</ChatPaneActionsProvider>
			</TurnFailureActionsProvider>
		),
	],
	args: {
		status: "failed",
		latest: true,
		turnId: "turn-1",
		error: { kind: "network", message: "fetch failed: ECONNRESET" },
	},
} satisfies Meta<typeof TurnStatusRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const UsageLimit: Story = {
	args: {
		error: { kind: "usage_limit", message: "You have hit your usage limit." },
	},
};

export const StoppedByUser: Story = {
	args: { status: "interrupted", error: undefined, userStop: "response" },
};

export const PausedOnClose: Story = {
	args: {
		status: "interrupted",
		error: { kind: "host_stopped", message: "The host stopped." },
	},
};

/** In a cloud workspace the box wakes on its own, so nothing is shown. */
export const PausedOnCloseInSandbox: Story = {
	args: PausedOnClose.args,
	decorators: [
		(Story) => (
			<SandboxAccessContext.Provider value={sandboxAccess}>
				<Story />
			</SandboxAccessContext.Provider>
		),
	],
};

export const FailedUnbrokenNarrow: Story = {
	args: { error: { kind: "crashed", message: LONG_WORD, detail: LONG_WORD } },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
