import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CloudWorkspaceRecordMenu } from "./CloudWorkspaceRecordMenu";

const meta = {
	component: CloudWorkspaceRecordMenu,
	decorators: [
		(Story) => (
			<div className="flex w-[240px] justify-end bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		isArchived: false,
		onSaveAsEnvironment: fn(),
		onArchive: fn(),
		onUnarchive: fn(),
	},
} satisfies Meta<typeof CloudWorkspaceRecordMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const openMenuWithItems =
	(items: string[]): Story["play"] =>
	async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "More actions" }),
		);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
		await expect(
			body.getAllByRole("menuitem").map((item) => item.textContent),
		).toEqual(items);
	};

export const Default: Story = {
	play: openMenuWithItems(["Save as environment", "Archive"]),
};

export const NotRunning: Story = {
	args: { onSaveAsEnvironment: undefined },
	play: openMenuWithItems(["Archive"]),
};

export const Archived: Story = {
	args: { isArchived: true, onSaveAsEnvironment: undefined },
	play: openMenuWithItems(["Unarchive"]),
};
