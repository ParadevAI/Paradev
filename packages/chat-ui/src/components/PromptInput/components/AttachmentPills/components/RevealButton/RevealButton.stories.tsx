import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AttachmentFileCard } from "../../../../../AttachmentFileCard";
import { RevealButton } from "./RevealButton";

const SCREENSHOT = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0ea5e9"/><circle cx="32" cy="32" r="18" fill="#f59e0b"/></svg>',
)}`;

const meta = {
	title: "Chat/PromptInput/RevealButton",
	component: RevealButton,
	args: { onClick: fn() },
	render: (args) => (
		<div className="group/pill relative shrink-0">
			<AttachmentFileCard name="relay.log" mediaType="text/plain" />
			<RevealButton {...args} />
		</div>
	),
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto flex max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof RevealButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HiddenUntilHoverOrFocus: Story = {
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: "Show in folder",
		});
		await expect(button).toHaveAttribute("title", "Show in folder");
		await expect(getComputedStyle(button).opacity).toBe("0");
	},
};

export const KeyboardFocused: Story = {
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: "Show in folder",
		});
		await userEvent.tab();
		await expect(button).toHaveFocus();
		await waitFor(() => expect(getComputedStyle(button).opacity).toBe("1"));
	},
};

export const OnImageThumbnail: Story = {
	render: (args) => (
		<div className="group/pill relative shrink-0">
			<img
				src={SCREENSHOT}
				alt="sidebar-regression.png"
				className="size-16 rounded-xl border-[0.5px] border-border object-cover"
			/>
			<RevealButton {...args} />
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const button = canvas.getByRole("button", { name: "Show in folder" });
		await userEvent.tab();
		await waitFor(() => expect(getComputedStyle(button).opacity).toBe("1"));
		const thumbnail = canvas
			.getByRole("img", { name: "sidebar-regression.png" })
			.getBoundingClientRect();
		const box = button.getBoundingClientRect();
		await expect(box.right).toBeLessThanOrEqual(thumbnail.right);
		await expect(box.bottom).toBeLessThanOrEqual(thumbnail.bottom);
	},
};

export const Clicked: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Show in folder" }),
		);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};
