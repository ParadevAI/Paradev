import type { Meta, StoryObj } from "@storybook/react-vite";
import { workspace as teammate } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceRowLayout/fixtures";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ArchivedWorkspaceRowView } from "./ArchivedWorkspaceRowView";

const workspace = { ...teammate, isCreatedByCurrentUser: true };
const meta = {
	component: ArchivedWorkspaceRowView,
	args: {
		workspace,
		timeLabel: "3h",
		archivedAtLabel: "Archived 3 hours ago",
		retentionLabel: "21h left",
		restore: { onRestore: fn() },
		onDeleteForever: fn(),
		onRowClick: fn(),
	},
	decorators: [
		(Story) => (
			<div className="@container w-full max-w-[940px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ArchivedWorkspaceRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Archived: Story = {};

export const DeletedSoon: Story = {
	args: { retentionLabel: "Deleting soon", isDeletedSoon: true },
};

export const CleanupStatuses: Story = {
	args: { onRowClick: fn(), retentionLabel: null },
	render: (args) => (
		<div data-archived-rows>
			{(
				[
					["Archive retention settings", "worktree", "nested-repository", "2h"],
					["Review release notes", "session", "local-commits", "3h"],
					["Inbox triage", "session", "uncommitted-changes", "3h"],
					["Fix sidebar keyboard navigation", "worktree", "failed", "4h"],
					["Update project icons", "worktree", undefined, "4h"],
				] as const
			).map(([name, type, reason, time]) => (
				<ArchivedWorkspaceRowView
					{...args}
					key={name}
					workspace={{
						...workspace,
						name,
						type,
						isCreatedByCurrentUser: true,
						projectName: type === "session" ? null : "Paradev",
					}}
					timeLabel={time}
					archivedAtLabel={`Archived ${time} ago`}
					cleanupReason={reason}
					retentionLabel={reason ? null : "Cleanup pending"}
				/>
			))}
		</div>
	),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		for (const row of canvasElement.querySelectorAll("[data-archived-row]")) {
			await expect(row.getBoundingClientRect().height).toBe(45);
		}
		const notice = canvas.getByRole("button", {
			name: /skipped.*Nested repository/,
		});
		const body = within(document.body);
		await userEvent.hover(notice);
		await expect(await body.findByRole("tooltip")).toHaveTextContent(
			/submodule/,
		);
		await userEvent.click(notice);
		const dialog = await body.findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(dialog).toHaveTextContent(/submodule/);
		await userEvent.click(dialog);
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
		await expect(args.onRowClick).not.toHaveBeenCalled();
	},
};

export const NarrowCleanupDetails: Story = {
	args: {
		cleanupReason: "local-commits",
		retentionLabel: null,
		onRowClick: fn(),
		workspace: {
			...workspace,
			name: "Review release notes",
			type: "session",
			projectName: null,
			isCreatedByCurrentUser: true,
		},
	},
	render: (args) => (
		<div className="@container w-80">
			<ArchivedWorkspaceRowView {...args} />
		</div>
	),
	play: async ({ canvasElement, args }) => {
		await userEvent.tab();
		await userEvent.tab();
		await expect(
			within(canvasElement).getByRole("button", {
				name: /skipped.*Local commits/,
			}),
		).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(dialog).toHaveTextContent(/initial commit/);
		await expect(args.onRowClick).not.toHaveBeenCalled();
	},
};

export const CloudArchive: Story = {
	args: {
		workspace: {
			...workspace,
			name: "PR #11495 review: Plugin reconnect card in chat",
			branch: "superset/cloud-pr-review-899af682",
			hostType: "cloud",
		},
		retentionLabel: null,
		timeLabel: "1h",
		archivedAtLabel: "Archived 1 hour ago",
		onDeleteForever: undefined,
	},
};

export const DeviceOffline: Story = {
	args: {
		workspace: {
			...workspace,
			hostType: "remote-device",
			hostName: "Mac Studio",
			hostIsOnline: false,
		},
		retentionLabel: null,
		timeLabel: "3h",
		archivedAtLabel: "Archived 3 hours ago",
		restore: {
			blockedReason: "Mac Studio: device offline",
			onRestore: fn(),
		},
		onRowClick: undefined,
		onDeleteForever: fn(),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Restore" }),
		).toBeDisabled();
		await userEvent.tab();
		await expect(
			canvas.getByRole("button", { name: "Delete forever" }),
		).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onDeleteForever).toHaveBeenCalledOnce();
		await expect(args.restore?.onRestore).not.toHaveBeenCalled();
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

export const MixedHosts: Story = {
	render: (args) => (
		<>
			<ArchivedWorkspaceRowView {...args} />
			<ArchivedWorkspaceRowView
				{...args}
				workspace={{
					...workspace,
					hostType: "cloud",
					branch: "superset/cloud-pr-review-899af682",
				}}
				onDeleteForever={undefined}
				retentionLabel={null}
			/>
		</>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const row of canvasElement.querySelectorAll("[data-archived-row]")) {
			await expect(row.getBoundingClientRect().height).toBe(45);
		}
		for (const label of ["paradev", "3h", "Restore"]) {
			const [device, cloud] = canvas.getAllByText(label);
			await expect(device.getBoundingClientRect().width).toBeGreaterThan(0);
			await expect(device.getBoundingClientRect().x).toBe(
				cloud.getBoundingClientRect().x,
			);
		}
	},
};

export const NarrowRemote: Story = {
	render: (args) => (
		<div className="@container w-80">
			<ArchivedWorkspaceRowView
				{...args}
				workspace={{
					...workspace,
					hostType: "remote-device",
					hostName: "Workstation",
				}}
				retentionLabel={null}
			/>
		</div>
	),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(args.workspace.name).getBoundingClientRect().width,
		).toBeGreaterThan(0);
		await userEvent.click(canvas.getByRole("button", { name: "Restore" }));
		await expect(args.restore?.onRestore).toHaveBeenCalledOnce();
	},
};

export const KeyboardRestore: Story = {
	args: { onRowClick: fn() },
	render: (args) => (
		<div data-archived-rows>
			<ArchivedWorkspaceRowView {...args} />
			<ArchivedWorkspaceRowView
				{...args}
				workspace={{ ...workspace, name: "Next workspace" }}
			/>
		</div>
	),
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.tab();
		await userEvent.keyboard("{ArrowDown}");
		await expect(
			canvas.getByRole("button", { name: /Next workspace/ }),
		).toHaveFocus();
		await userEvent.keyboard("{ArrowUp}{Enter}");
		await expect(args.onRowClick).toHaveBeenCalledOnce();
		await expect(
			canvas.getByRole("button", { name: /Next workspace/ }),
		).toHaveFocus();
	},
};

export const TeammateArchive: Story = {
	args: {
		workspace: teammate,
		restore: undefined,
		onDeleteForever: undefined,
		onRowClick: undefined,
		retentionLabel: null,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByRole("button", { name: "Restore" }),
		).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole("button", { name: /Delete/ }),
		).not.toBeInTheDocument();
	},
};
