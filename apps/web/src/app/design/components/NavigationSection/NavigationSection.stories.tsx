import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { NavigationSection } from "./NavigationSection";

const meta = {
	title: "Design/Navigation section",
	component: NavigationSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof NavigationSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("tab", { name: "Terminal" }),
		).toHaveAttribute("aria-selected", "true");
	},
};

export const NavigationMenuOpen: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Product" }));
		await waitFor(() =>
			expect(canvas.getByText("Parallel agent worktrees")).toBeVisible(),
		);
	},
};
