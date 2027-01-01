import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, within } from "storybook/test";
import { ArchivedRetentionSetting } from "./ArchivedRetentionSetting";

const retention = {
	userId: "alice",
	hours: 24,
	supportsHours: true,
	overrides: [],
	isLoading: false,
	isSaving: false,
	setHours: fn(),
	listArchives: async () =>
		[
			["alice", "18:00:00"],
			["bob", "18:00:00"],
			[null, "18:00:00"],
			["alice", "19:59:00"],
			["alice", "19:59:30"],
		].map(([createdByUserId, time], index) => ({
			id: String(index),
			createdByUserId,
			archivedAt: Date.parse(`2026-12-04T${time}Z`),
			archiveReason: "user" as const,
		})),
};
const meta = {
	component: ArchivedRetentionSetting,
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00Z")),
	args: { retention },
} satisfies Meta<typeof ArchivedRetentionSetting>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PersonalRetention: Story = {
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("combobox", {
			name: "Automatically delete my archives",
		});
		await userEvent.hover(trigger);
		await expect(
			await within(canvasElement.ownerDocument.body).findByRole("tooltip"),
		).toHaveTextContent("existing and future archives on this device");
	},
};
export const Saving: Story = {
	args: { retention: { ...retention, isSaving: true } },
};
export const SharedDevice: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(canvas.getByRole("combobox"));
		await userEvent.click(
			await page.findByRole("option", { name: "After 1 hour" }),
		);
		const dialog = await page.findByRole("alertdialog");
		await expect(dialog).toHaveTextContent(
			`One of your archives on ${args.hostName ?? "this device"}`,
		);
		await expect(dialog).toHaveAccessibleName(
			"Change automatic deletion to 1 hour?",
		);
		await expect(dialog).toHaveTextContent(
			"Files ignored by Git will be lost.",
		);
		await expect(
			within(dialog).getByRole("button", { name: "Save setting" }),
		).toBeEnabled();
		await expect(args.retention.setHours).not.toHaveBeenCalled();
	},
};

export const RemoteDevice: Story = {
	args: { hostName: "Build Mac" },
	play: SharedDevice.play,
};

export const OneMinute: Story = {
	play: async ({ canvasElement, args }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(within(canvasElement).getByRole("combobox"));
		await userEvent.click(
			await page.findByRole("option", { name: "After 1 minute" }),
		);
		const dialog = await page.findByRole("alertdialog");
		await expect(dialog).toHaveAccessibleName(
			"Change automatic deletion to 1 minute?",
		);
		await expect(dialog).toHaveTextContent("2 of your archives on this device");
		await expect(args.retention.setHours).not.toHaveBeenCalled();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Save setting" }),
		);
		await expect(args.retention.setHours).toHaveBeenCalledWith(0);
	},
};
