import type { Meta, StoryObj } from "@storybook/react-vite";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme } from "shared/themes";
import { expect, within } from "storybook/test";
import { CloudSetupHint } from "./CloudSetupHint";

useThemeStore.setState({ activeTheme: darkTheme });

const meta = {
	component: CloudSetupHint,
	args: { agentLabel: "Claude", steps: ["github", "account"] },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CloudSetupHint>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GitHubAndAccount: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				/install the Paradev GitHub App and add an account/,
			),
		).toBeVisible();
	},
};

export const GitHubOnly: Story = { args: { steps: ["github"] } };

export const AccountOnly: Story = { args: { steps: ["account"] } };
