import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { CloudSetupHint } from "./CloudSetupHint";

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
		await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
			/install the Paradev GitHub App and add an account/,
		);
	},
};

export const GitHubOnly: Story = { args: { steps: ["github"] } };

export const AccountOnly: Story = { args: { steps: ["account"] } };
