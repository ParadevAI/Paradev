import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { AiChatSection } from "./AiChatSection";

const meta = {
	title: "Design/AI conversation section",
	component: AiChatSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AiChatSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Nice, open a PR when ready.")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Summarize this diff" }),
		).toBeVisible();
	},
};
