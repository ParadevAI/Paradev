import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, waitFor, within } from "storybook/test";
import { SecuritySettings } from "./SecuritySettings";

function withRelay(answer?: () => unknown) {
	return (Story: () => React.ReactNode) => (
		<StoryElectronTrpcProvider
			answers={
				answer ? { "settings.getExposeHostServiceViaRelay": answer } : {}
			}
		>
			<Story />
		</StoryElectronTrpcProvider>
	);
}

const meta = {
	component: SecuritySettings,
} satisfies Meta<typeof SecuritySettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RelayOff: Story = {
	decorators: [withRelay(() => false)],
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("switch");
		await waitFor(() => expect(toggle).toBeEnabled());
		await expect(toggle).not.toBeChecked();
	},
};

export const RelayOn: Story = {
	decorators: [withRelay(() => true)],
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("switch");
		await waitFor(() => expect(toggle).toBeEnabled());
		await expect(toggle).toBeChecked();
	},
};

export const Loading: Story = {
	decorators: [withRelay()],
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("switch")).toBeDisabled();
	},
};

export const Narrow: Story = {
	decorators: [
		withRelay(() => true),
		(Story) => <div className="w-[360px]">{Story()}</div>,
	],
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("switch");
		const label = within(canvasElement).getByText(
			"Allow remote access to this device via relay",
		);
		await expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(
			toggle.getBoundingClientRect().left,
		);
	},
};
