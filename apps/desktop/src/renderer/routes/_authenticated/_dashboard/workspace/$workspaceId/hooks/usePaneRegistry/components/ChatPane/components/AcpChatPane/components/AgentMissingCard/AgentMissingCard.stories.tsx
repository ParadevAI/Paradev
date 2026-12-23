import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AgentMissingCard } from "./AgentMissingCard";

const DETAIL =
	"claude was not found, so this chat cannot start. Install claude 2.1.226 or newer and make sure it is on your PATH. Install with: curl -fsSL https://claude.ai/install.sh | bash";

const meta = {
	component: AgentMissingCard,
	args: {
		agent: "claude",
		detail: DETAIL,
		otherAgents: [
			{ presetId: "codex", label: "Codex" },
			{ presetId: "gemini", label: "Gemini" },
		],
		onUseAgent: fn(),
		onRetry: fn(),
	},
} satisfies Meta<typeof AgentMissingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Missing: Story = {};

export const DetailsOpen: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Details" }));
		await expect(await canvas.findByText(DETAIL)).toBeVisible();
	},
};

export const NoOtherAgent: Story = {
	args: { otherAgents: [], detail: undefined },
};

export const Installing: Story = {
	args: { installRunning: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("button", { name: "Cancel" });
		await expect(canvas.queryByRole("button", { name: "Details" })).toBeNull();
	},
};

export const Installed: Story = {
	args: { installed: true },
};

export const Outdated: Story = {
	args: {
		outdated: { version: "2.0.1", minVersion: "2.1.226", ownInstall: false },
	},
};

export const OutdatedOwnInstall: Story = {
	args: {
		outdated: { version: "2.0.1", minVersion: "2.1.226", ownInstall: true },
	},
};
