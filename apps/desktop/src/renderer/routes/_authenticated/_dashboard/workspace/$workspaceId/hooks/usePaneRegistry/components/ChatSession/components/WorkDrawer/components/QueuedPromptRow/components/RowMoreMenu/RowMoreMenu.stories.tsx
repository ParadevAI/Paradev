import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RowMoreMenu } from "./RowMoreMenu";

const meta = {
	component: RowMoreMenu,
	args: { tabbable: true, onEdit: fn() },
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
