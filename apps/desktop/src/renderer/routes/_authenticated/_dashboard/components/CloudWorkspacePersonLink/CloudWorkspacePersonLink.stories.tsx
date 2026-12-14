import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import { CloudWorkspacePersonLink } from "./CloudWorkspacePersonLink";

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2563eb"/></svg>',
)}`;

const meta = {
	component: CloudWorkspacePersonLink,
	decorators: [
		(Story) => (
			<div className="w-[360px] text-[13px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		person: { userId: "avi", name: "Avi Peltz", image: null },
		onOpen: fn(),
	},
} satisfies Meta<typeof CloudWorkspacePersonLink>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithAvatar: Story = {};

export const NameOnly: Story = { args: { showAvatar: false } };

export const LongName: Story = {
	args: {
		person: { userId: "harshith", name: "Harshith Mullapudi", image: null },
	},
};

export const WithPhoto: Story = {
	args: { person: { userId: "avi", name: "Avi Peltz", image: PHOTO } },
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button");
		await waitFor(() => expect(button.querySelector("img")).not.toBeNull());
		await expect(button).toHaveAccessibleName("Avi Peltz");
	},
};
