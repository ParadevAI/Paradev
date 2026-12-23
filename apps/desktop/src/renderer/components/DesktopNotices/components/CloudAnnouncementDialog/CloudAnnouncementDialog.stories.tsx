import type { Meta, StoryObj } from "@storybook/react-vite";
import { COMPANY } from "@superset/shared/constants";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CloudAnnouncementDialog } from "./CloudAnnouncementDialog";

const openUrl = fn();
const meta = {
	component: CloudAnnouncementDialog,
	args: { onDismiss: fn() },
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider answers={{ "external.openUrl": openUrl }}>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
} satisfies Meta<typeof CloudAnnouncementDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Keyboard: Story = {
	play: async ({ args }) => {
		const dialog = within(await within(document.body).findByRole("dialog"));
		const dismiss = dialog.getByRole("button", { name: "Got it" });
		await waitFor(() => expect(dismiss).toHaveFocus());
		await userEvent.tab();
		await expect(
			dialog.getByRole("button", { name: "Learn more" }),
		).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await waitFor(() =>
			expect(openUrl).toHaveBeenCalledWith(`${COMPANY.MARKETING_URL}/cloud`),
		);
		await expect(args.onDismiss).not.toHaveBeenCalled();
		await userEvent.keyboard("{Escape}");
		await expect(args.onDismiss).toHaveBeenCalledOnce();
	},
};
