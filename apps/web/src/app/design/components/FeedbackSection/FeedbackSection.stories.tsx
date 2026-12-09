import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { FeedbackSection } from "./FeedbackSection";

const meta = {
	title: "Design/Feedback section",
	component: FeedbackSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof FeedbackSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Worktree out of sync"),
		).toBeVisible();
	},
};

export const SuccessToast: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Success" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByText("Workspace created"),
			).toBeVisible(),
		);
	},
};
