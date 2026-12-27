import type { Meta, StoryObj } from "@storybook/react-vite";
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
		["alice", "bob", null].map((createdByUserId, index) => ({
			id: String(index),
			createdByUserId,
			archivedAt: Date.now() - 7200000,
			archiveReason: "user" as const,
		})),
};
const meta = {
	component: ArchivedRetentionSetting,
	args: { retention },
} satisfies Meta<typeof ArchivedRetentionSetting>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PersonalRetention: Story = {};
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
		await expect(dialog).toHaveTextContent("Only your archives on this device");
		await expect(dialog).toHaveTextContent("delete one folder");
		await expect(args.retention.setHours).not.toHaveBeenCalled();
	},
};
