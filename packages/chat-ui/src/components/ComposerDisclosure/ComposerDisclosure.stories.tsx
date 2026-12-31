import type { Meta, StoryObj } from "@storybook/react-vite";
import { ListTodo } from "lucide-react";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ComposerDisclosure } from "./ComposerDisclosure";

const meta = {
	title: "Chat/ComposerDisclosure",
	component: ComposerDisclosure,
	args: {
		title: "Review the release checklist",
		icon: <ListTodo className="size-4 shrink-0" />,
		children: <input className="mx-3 mb-3 max-w-full" aria-label="Notes" />,
		open: false,
		onOpenChange: fn(),
	},
	render: function Example(args) {
		const [open, setOpen] = useState(args.open);
		return (
			<div className="w-80 max-w-full">
				<ComposerDisclosure
					{...args}
					open={open}
					onOpenChange={(value) => {
						args.onOpenChange(value);
						setOpen(value);
					}}
				/>
			</div>
		);
	},
} satisfies Meta<typeof ComposerDisclosure>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button");
		await userEvent.click(trigger);
		await userEvent.type(canvas.getByRole("textbox"), "Check artifacts");
		await userEvent.keyboard("{Escape}");
		await expect(trigger).toHaveFocus();
		await expect(trigger).toHaveAttribute("aria-expanded", "false");
		await expect(canvas.queryByRole("textbox")).toBeNull();
		await userEvent.keyboard("{Enter}");
		await expect(trigger).toHaveAttribute("aria-expanded", "true");
		await expect(canvas.getByRole("textbox")).toHaveValue("Check artifacts");
	},
};
export const Expanded: Story = {
	args: { open: true, expandedTitle: "Release checklist" },
};
