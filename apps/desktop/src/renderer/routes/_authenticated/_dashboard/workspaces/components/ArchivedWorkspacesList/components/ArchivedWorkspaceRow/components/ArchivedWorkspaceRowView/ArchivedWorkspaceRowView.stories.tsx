import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ArchivedWorkspaceRowView } from "./ArchivedWorkspaceRowView";

const meta = {
	component: ArchivedWorkspaceRowView,
	args: {
		name: "sidebar-quota-rings",
		projectName: "paradev",
		projectIconUrl: null,
		place: "this-device",
		placeLabel: "Avi's MacBook Pro",
		timeLabel: "21h left",
		restore: { onRestore: fn() },
		onDeleteForever: fn(),
		onRowClick: fn(),
	},
	decorators: [
		(Story) => (
			<div className="@container w-[720px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ArchivedWorkspaceRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Archived: Story = {};

export const DeletedSoon: Story = {
	args: { timeLabel: "40m left", isDeletedSoon: true },
};

export const CloudArchive: Story = {
	args: {
		name: "cloud-onboarding-flow",
		place: "cloud",
		placeLabel: "Cloud workspace",
		timeLabel: "Archived 1 hour ago",
		onDeleteForever: undefined,
	},
};

export const DeviceOffline: Story = {
	args: {
		place: "other-device",
		placeLabel: "Mac Studio",
		timeLabel: "Archived 3 hours ago",
		restore: {
			blockedReason: "Mac Studio: device offline",
			onRestore: fn(),
		},
		onRowClick: undefined,
	},
};

export const RestoreButtonDoesNotAlsoClickTheRow: Story = {
	args: { restore: { onRestore: fn() }, onRowClick: fn() },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Restore" }),
		);
		await expect(args.restore?.onRestore).toHaveBeenCalledTimes(1);
		await expect(args.onRowClick).not.toHaveBeenCalled();
	},
};

export const DeleteForeverAppearsOnKeyboardFocus: Story = {
	args: { onDeleteForever: fn(), onRowClick: fn() },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByRole("button", { name: "Delete forever" }),
		).toBeNull();
		await userEvent.tab();
		await userEvent.click(
			await canvas.findByRole("button", { name: "Delete forever" }),
		);
		await expect(args.onDeleteForever).toHaveBeenCalledTimes(1);
		await expect(args.onRowClick).not.toHaveBeenCalled();
	},
};

export const BackAfterFailedRestore: Story = {
	args: { isBackAfterFailedRestore: true },
};
