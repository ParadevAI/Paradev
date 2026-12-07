import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { never, PAGE_TITLE } from "../../../../fixtures";
import { RenamePageDialog } from "./RenamePageDialog";

const NEW_TITLE = "Onboarding funnel review, November";

const meta = {
	title: "Page comments/Rename page dialog",
	component: RenamePageDialog,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background">
				<Story />
			</div>
		),
	],
	args: {
		open: true,
		onOpenChange: fn(),
		title: PAGE_TITLE,
		onRename: fn(async () => {}),
	},
} satisfies Meta<typeof RenamePageDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const retitle = async () => {
	const dialog = within(await within(document.body).findByRole("dialog"));
	const input = dialog.getByRole("textbox", { name: "Page title" });
	await userEvent.clear(input);
	await userEvent.type(input, NEW_TITLE);
	return dialog;
};

/** The title as it is: nothing to save yet. */
export const Unchanged: Story = {
	play: async () => {
		const dialog = within(await within(document.body).findByRole("dialog"));
		await expect(dialog.getByRole("button", { name: "Rename" })).toBeDisabled();
	},
};

export const Edited: Story = {
	play: async () => {
		const dialog = await retitle();
		await expect(dialog.getByRole("button", { name: "Rename" })).toBeEnabled();
	},
};

export const Saving: Story = {
	args: { onRename: fn(never) },
	play: async ({ args }) => {
		const dialog = await retitle();
		await userEvent.click(dialog.getByRole("button", { name: "Rename" }));
		await expect(args.onRename).toHaveBeenCalledWith(NEW_TITLE);
		await expect(
			await dialog.findByRole("textbox", { name: "Page title" }),
		).toBeDisabled();
	},
};
