import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, userEvent, within } from "storybook/test";
import { RingtonesSettings } from "./RingtonesSettings";

const meta = {
	component: RingtonesSettings,
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{
					"ringtone.getCustom": () => null,
					"settings.getNotificationSoundsMuted": () => false,
					"settings.getNotificationVolume": () => 60,
				}}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
} satisfies Meta<typeof RingtonesSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const KeyboardFocus: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const first = canvas.getByRole("button", { name: /^(?!Play ).*Shamisen/ });
		const last = canvas.getByRole("button", { name: /^(?!Play ).*Tribute/ });
		const list = first.parentElement;
		if (!list) throw new Error("Expected the ringtone list");

		canvas.getByRole("button", { name: "Add custom audio" }).focus();
		await userEvent.tab();
		await expect(first).toHaveFocus();
		canvas.getByRole("button", { name: "Play Shabalaba" }).focus();
		await userEvent.tab();
		await expect(last).toHaveFocus();

		const listStyle = getComputedStyle(list);
		const firstStyle = getComputedStyle(first);
		const lastStyle = getComputedStyle(last);
		await expect(parseFloat(firstStyle.borderTopRightRadius)).toBe(
			parseFloat(listStyle.borderTopRightRadius) -
				parseFloat(listStyle.borderTopWidth),
		);
		await expect(parseFloat(lastStyle.borderBottomRightRadius)).toBe(
			parseFloat(listStyle.borderBottomRightRadius) -
				parseFloat(listStyle.borderBottomWidth),
		);
	},
};
