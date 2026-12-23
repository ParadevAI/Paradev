import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { MenusSection } from "./MenusSection";

const meta = {
	title: "Design/Menus section",
	component: MenusSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof MenusSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Right-click here"),
		).toBeVisible();
	},
};

export const DropdownMenuOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Workspace actions" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("menuitemcheckbox", {
				name: "Show diff panel",
			}),
		).toBeVisible();
	},
};

export const ContextMenuOpen: Story = {
	play: async ({ canvasElement }) => {
		const target = within(canvasElement).getByText("Right-click here");
		const box = target.getBoundingClientRect();
		await userEvent.pointer({
			keys: "[MouseRight]",
			target,
			coords: {
				clientX: box.left + box.width / 2,
				clientY: box.top + box.height / 2,
			},
		});
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("menuitem", { name: "Reveal in Finder" }),
		).toBeVisible();
	},
};

export const MenubarOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("menuitem", { name: "File" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("menuitem", { name: /New workspace/ }),
		).toBeVisible();
	},
};
