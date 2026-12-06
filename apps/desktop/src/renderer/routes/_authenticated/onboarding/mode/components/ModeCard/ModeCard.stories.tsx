import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ChatSketch } from "../ChatSketch";
import { TerminalSketch } from "../TerminalSketch";
import { ModeCard } from "./ModeCard";

const meta = {
	component: ModeCard,
	decorators: [
		(Story) => (
			<div className="w-[330px]">
				<Story />
			</div>
		),
	],
	args: {
		name: "agent-mode",
		title: "Chat",
		sketch: <ChatSketch active />,
		selected: true,
		onSelect: fn(),
	},
} satisfies Meta<typeof ModeCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChatSelected: Story = {
	play: async ({ args, canvasElement }) => {
		const radio = within(canvasElement).getByRole("radio", { name: "Chat" });
		await expect(radio).toBeChecked();
		await userEvent.click(radio);
		await expect(args.onSelect).not.toHaveBeenCalled();
	},
};

export const ChatNotSelected: Story = {
	args: { sketch: <ChatSketch active={false} />, selected: false },
	play: async ({ args, canvasElement }) => {
		const radio = within(canvasElement).getByRole("radio", { name: "Chat" });
		await expect(radio).not.toBeChecked();
		await userEvent.click(within(canvasElement).getByText("Chat"));
		await expect(args.onSelect).toHaveBeenCalledOnce();
	},
};

export const TerminalSelected: Story = {
	args: { title: "Terminal", sketch: <TerminalSketch active /> },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("radio", { name: "Terminal" }),
		).toBeChecked();
	},
};

export const TerminalNotSelected: Story = {
	args: {
		title: "Terminal",
		sketch: <TerminalSketch active={false} />,
		selected: false,
	},
	play: async ({ args, canvasElement }) => {
		const radio = within(canvasElement).getByRole("radio", {
			name: "Terminal",
		});
		await expect(radio).not.toBeChecked();
		await userEvent.click(radio);
		await expect(args.onSelect).toHaveBeenCalledOnce();
	},
};
