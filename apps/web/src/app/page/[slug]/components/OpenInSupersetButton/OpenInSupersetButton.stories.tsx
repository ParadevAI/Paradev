import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PAGE_SLUG } from "../../fixtures";
import { OpenInSupersetButton } from "./OpenInSupersetButton";

const meta = {
	title: "Pages/Open in Paradev button",
	component: OpenInSupersetButton,
	args: { slug: PAGE_SLUG },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OpenInSupersetButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const link = within(canvasElement).getByRole("link", {
			name: "Open in Paradev",
		});
		await expect(link).toBeVisible();
		await expect(link).toHaveAttribute("href", `paradev://pages/${PAGE_SLUG}`);
	},
};

export const Tooltip: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("link", { name: "Open in Paradev" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip")).toBeVisible(),
		);
		await expect(within(document.body).getByRole("tooltip")).toHaveTextContent(
			"Open in Paradev",
		);
	},
};
