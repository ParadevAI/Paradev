import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { GhAuthDialog } from "./GhAuthDialog";

const meta = {
	component: GhAuthDialog,
	decorators: [
		(Story) => (
			<div className="h-[520px]">
				<Story />
			</div>
		),
	],
	args: {
		open: true,
		mode: "auth",
		onOpenChange: fn(),
		onExit: fn(),
	},
} satisfies Meta<typeof GhAuthDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialogOf = async () => {
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
};

export const SignIn: Story = {
	play: async ({ args }) => {
		const dialog = await dialogOf();
		await expect(
			dialog.getByRole("heading", { name: "Sign in to GitHub CLI" }),
		).toBeVisible();
		await expect(dialog.getByText("Follow the prompts below")).toBeVisible();
		await userEvent.keyboard("{Escape}");
		await expect(args.onOpenChange).toHaveBeenCalledWith(false);
	},
};

export const Install: Story = {
	args: { mode: "install" },
	play: async () => {
		const dialog = await dialogOf();
		await expect(
			dialog.getByRole("heading", { name: "Install GitHub CLI" }),
		).toBeVisible();
		await expect(dialog.getByText("Follow the prompts below")).toBeVisible();
	},
};
