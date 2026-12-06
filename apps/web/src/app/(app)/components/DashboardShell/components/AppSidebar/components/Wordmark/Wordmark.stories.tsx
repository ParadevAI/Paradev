import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { Wordmark } from "./Wordmark";

const meta = {
	title: "Dashboard/Wordmark",
	component: Wordmark,
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Wordmark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByTitle("Paradev")).toBeVisible();
	},
};
