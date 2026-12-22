import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RowMoreMenu } from "./RowMoreMenu";

const meta = {
	component: RowMoreMenu,
	args: {
		tabbable: true,
		onEdit: fn(),
		onRemove: fn(),
		removeFolded: (): boolean => false,
	},
} satisfies Meta<typeof RowMoreMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await waitFor(() =>
			expect(
				within(document.body).getByRole("menuitem", {
					name: i18n._(msg({ message: "Edit" })),
				}),
			).toBeVisible(),
		);
	},
};

export const RemoveWhenFolded: Story = {
	args: { removeFolded: () => true },
	play: async ({ args, canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button");
		await userEvent.click(trigger);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: i18n._(msg({ message: "Remove" })),
			}),
		);
		await waitFor(() => expect(args.onRemove).toHaveBeenCalledOnce());
		await expect(trigger).toHaveFocus();
		await expect(args.onEdit).not.toHaveBeenCalled();
	},
};
