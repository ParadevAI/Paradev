import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ActionsSection } from "./ActionsSection";

const meta = {
	title: "Design/Actions section",
	component: ActionsSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ActionsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", { name: "Button — variants" }),
		).toBeVisible();
	},
};

export const SplitButtonMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Choose app" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("menuitem", { name: "VS Code" }),
		).toBeVisible();
	},
};
