import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, within } from "storybook/test";
import { SessionHeader } from "./SessionHeader";

const meta = {
	component: SessionHeader,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="border"
				data-testid="frame"
				style={{ width: parameters.paneWidth ?? 720 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		session: { status: "idle", harness: "claude" },
		connection: "open",
	},
} satisfies Meta<typeof SessionHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const IdleLive: Story = {};

export const Starting: Story = {
	args: { session: { status: "starting", harness: "codex" } },
};

export const Working: Story = {
	args: { session: { status: "running", harness: "claude" } },
};

export const NeedsInput: Story = {
	args: { session: { status: "awaiting_input", harness: "claude" } },
};

export const OptionalQuestion: Story = {
	args: {
		session: {
			status: "awaiting_input",
			harness: "codex-acp",
			awaitingOptionalInput: true,
		},
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Idle")).toBeVisible();
	},
};

export const NotLoaded: Story = {
	args: { session: { status: "not_loaded", harness: "claude" } },
};

export const OfflineSession: Story = {
	args: {
		session: { status: "offline", harness: "claude" },
		connection: "closed",
	},
};

export const Dead: Story = {
	args: { session: { status: "dead", harness: "claude" } },
};

export const Connecting: Story = {
	args: { session: null, connection: "connecting" },
};

export const WithSlots: Story = {
	args: {
		left: <span className="text-foreground">Fix the flaky login test</span>,
		right: <span>3 queued</span>,
	},
};

export const LongContent: Story = {
	args: {
		session: {
			status: "awaiting_input",
			harness: "custom-agent-harness-with-a-very-long-identifier-v2",
		},
		left: (
			<span className="min-w-0 truncate text-foreground">
				Plan the migration of every settings page to the new layout and list the
				risks for each one
			</span>
		),
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: LongContent.args,
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
