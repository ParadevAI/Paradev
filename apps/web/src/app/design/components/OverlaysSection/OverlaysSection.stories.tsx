import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { OverlaysSection } from "./OverlaysSection";

const meta = {
	title: "Design/Overlays section",
	component: OverlaysSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OverlaysSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByPlaceholderText("Type a command or search…"),
		).toBeVisible();
	},
};

export const DialogOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open dialog" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("dialog", { name: "Rename workspace" }),
			).toBeVisible(),
		);
	},
};

export const AlertDialogOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Delete workspace" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("alertdialog", {
					name: "Delete this workspace?",
				}),
			).toBeVisible(),
		);
	},
};

export const SheetOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open sheet" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("dialog", {
					name: "Workspace settings",
				}),
			).toBeVisible(),
		);
	},
};

export const DrawerOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open drawer" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("dialog", { name: "Session details" }),
			).toBeVisible(),
		);
	},
};

export const PopoverOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Preferences" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByText("Terminal font size"),
			).toBeVisible(),
		);
	},
};

export const HoverCardOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "@superset" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByText(
					"Run 10+ parallel coding agents on your machine.",
				),
			).toBeVisible(),
		);
	},
};

export const TooltipOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "With arrow" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip")).toHaveTextContent(
				"showArrow opt-in",
			),
		);
	},
};
