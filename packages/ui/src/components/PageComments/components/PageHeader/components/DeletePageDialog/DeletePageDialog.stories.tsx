import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "../../../../../ui/button";
import { Toaster } from "../../../../../ui/sonner";
import { never, PAGE_TITLE } from "../../../../fixtures";
import { DeletePageDialog } from "./DeletePageDialog";

const meta = {
	title: "Page comments/Delete page dialog",
	component: DeletePageDialog,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background">
				<Story />
				<Toaster />
			</div>
		),
	],
	args: {
		open: true,
		onOpenChange: fn(),
		title: PAGE_TITLE,
		versionCount: 1,
		onConfirm: fn(async () => {}),
	},
} satisfies Meta<typeof DeletePageDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const confirm = async () => {
	const dialog = within(await within(document.body).findByRole("alertdialog"));
	await userEvent.click(dialog.getByRole("button", { name: "Delete page" }));
	return dialog;
};

export const OneVersion: Story = {};

export const SeveralVersions: Story = { args: { versionCount: 4 } };

export const Deleting: Story = {
	args: { onConfirm: fn(never) },
	play: async ({ args }) => {
		const dialog = await confirm();
		await expect(
			await dialog.findByRole("button", { name: "Deleting…" }),
		).toBeDisabled();
		await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
		await userEvent.keyboard("{Escape}");
		await expect(args.onOpenChange).not.toHaveBeenCalled();
	},
};

function OpenedFromMenu(args: ComponentProps<typeof DeletePageDialog>) {
	const [open, setOpen] = useState(true);
	return (
		<>
			<Button variant="ghost" data-return-focus>
				Actions for {PAGE_TITLE}
			</Button>
			<DeletePageDialog
				{...args}
				open={open}
				onOpenChange={(next) => {
					args.onOpenChange(next);
					setOpen(next);
				}}
			/>
		</>
	);
}

/** The caller decides where focus goes when the dialog closes. */
export const ReturnsFocus: Story = {
	args: {
		onCloseAutoFocus: fn((event: Event) => {
			event.preventDefault();
			document.querySelector<HTMLElement>("[data-return-focus]")?.focus();
		}),
	},
	render: (args) => <OpenedFromMenu {...args} />,
	play: async ({ args }) => {
		const dialog = within(
			await within(document.body).findByRole("alertdialog"),
		);
		await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		await waitFor(() => expect(args.onCloseAutoFocus).toHaveBeenCalledTimes(1));
		await waitFor(() =>
			expect(
				within(document.body).getByRole("button", {
					name: `Actions for ${PAGE_TITLE}`,
				}),
			).toHaveFocus(),
		);
	},
};

/** The delete was refused: the dialog stays open and a toast says why. */
export const Failed: Story = {
	args: {
		onConfirm: fn(async () => {
			throw new Error("A publish is in progress. Try again when it is done.");
		}),
	},
	play: async ({ args }) => {
		const dialog = await confirm();
		const toast = await within(document.body).findByText(
			"A publish is in progress. Try again when it is done.",
		);
		await waitFor(() => expect(toast).toBeVisible());
		await expect(
			dialog.getByRole("button", { name: "Delete page" }),
		).toBeEnabled();
		await expect(args.onOpenChange).not.toHaveBeenCalled();
	},
};
