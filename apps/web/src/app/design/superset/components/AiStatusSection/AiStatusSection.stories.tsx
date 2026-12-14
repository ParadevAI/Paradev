import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { AiStatusSection } from "./AiStatusSection";

const meta = {
	title: "Design/AI status section",
	component: AiStatusSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AiStatusSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Done (isShimmering=false)"),
		).toBeVisible();
	},
};
