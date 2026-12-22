import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { DeletedProjectRow } from "./DeletedProjectRow";

const NOW = new Date("2026-12-04T20:00:00.000Z").getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

const meta = {
	component: DeletedProjectRow,
	beforeEach: () => freezeTime(new Date(NOW)),
	args: {
		project: {
			id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
			name: "web",
			deletedAt: NOW - 3 * 60 * 60 * 1000,
			deletedByUserId: "a1b2c3d4-0000-4000-8000-000000000001",
			purgeAt: NOW + 29 * DAY_MS + 60_000,
			hosts: [{ hostId: "host-1", url: "http://127.0.0.1:51741" }],
		},
		deviceNames: "Maya's MacBook Pro",
		deletedBy: "Maya Chen",
		canRestore: true,
		isRestoring: false,
		onRestore: fn(),
		onDeletePermanently: fn(),
	},
	decorators: [
		(Story) => (
			<ul className="w-full max-w-4xl divide-y border-y">
				<Story />
			</ul>
		),
	],
} satisfies Meta<typeof DeletedProjectRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvasElement).toHaveTextContent(
			"Deleted by Maya Chen 3 hours ago · Maya's MacBook Pro",
		);
		await expect(canvas.getByText("30 days left")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Restore" }));
		await expect(args.onRestore).toHaveBeenCalledOnce();
	},
};

export const DeletedByUnknownMember: Story = {
	args: { deletedBy: null },
	play: async ({ canvasElement }) => {
		await expect(canvasElement).toHaveTextContent(
			"Deleted 3 hours ago · Maya's MacBook Pro",
		);
	},
};

export const LastDay: Story = {
	args: {
		project: { ...meta.args.project, purgeAt: NOW + 2 * 60 * 60 * 1000 },
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("1 day left")).toBeVisible();
	},
};

export const PastPurgeDate: Story = {
	args: { project: { ...meta.args.project, purgeAt: NOW - DAY_MS } },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("0 days left")).toBeVisible();
	},
};

export const NoPermissionToRestore: Story = {
	args: { canRestore: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Restore" }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("button", { name: "Delete permanently" }),
		).toBeDisabled();
	},
};

export const Restoring: Story = {
	args: { isRestoring: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Restoring…" }),
		).toBeDisabled();
	},
};

export const LongNamesNarrow: Story = {
	args: {
		project: {
			...meta.args.project,
			name: "customer-analytics-warehouse-nightly-backfills-and-staging-data",
		},
		deletedBy: "Maximilian Alexander Featherstonehaugh",
		deviceNames:
			"Maximilian's MacBook Pro (Engineering), build-server-eu-west-1.acme.internal",
	},
	decorators: [
		(Story) => (
			<ul className="w-[560px] divide-y border-y">
				<Story />
			</ul>
		),
	],
	play: async ({ canvasElement }) => {
		const row = canvasElement.querySelector("li");
		if (!row) throw new Error("Expected the row");
		const name = within(row).getByText(/customer-analytics-warehouse/);
		await expect(name.clientWidth).toBeGreaterThanOrEqual(120);
		expectSoundLayout(row);
	},
};
