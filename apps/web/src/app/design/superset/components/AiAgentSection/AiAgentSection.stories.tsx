import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { AiAgentSection } from "./AiAgentSection";

const meta = {
	title: "Design/AI agent activity section",
	component: AiAgentSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AiAgentSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByText("Baking the chip style into tooltip.tsx"),
			).toBeVisible(),
		);
		await expect(
			canvas.getByText("Strip redundant overrides at call sites"),
		).toBeVisible();
	},
};
