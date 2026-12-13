import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CustomLaneDialog } from "./CustomLaneDialog";

const meta = {
	component: CustomLaneDialog,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<div className="h-[360px] bg-background">
				<Story />
			</div>
		),
	],
	args: {
		request: { key: "new-section", initialName: null },
		onOpenChange: fn(),
		onSubmit: fn(),
	},
} satisfies Meta<typeof CustomLaneDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NewSection: Story = {};

export const RenameSection: Story = {
	args: { request: { key: "rename-section", initialName: "Client work" } },
};

export const BlankNameCannotBeCreated: Story = {
	play: async () => {
		const dialog = within(document.body);
		const field = await dialog.findByRole("textbox", { name: "Section name" });
		await userEvent.type(field, "   ");
		await waitFor(() =>
			expect(
				dialog.getByRole("button", { name: "Create section" }),
			).toBeDisabled(),
		);
	},
};

export const SubmitsTheTrimmedName: Story = {
	play: async ({ args }) => {
		const dialog = within(document.body);
		const field = await dialog.findByRole("textbox", { name: "Section name" });
		await userEvent.type(field, "  Side projects  {Enter}");
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith("Side projects"),
		);
	},
};
