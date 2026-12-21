import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { useRingtoneStore } from "renderer/stores/ringtone/store";
import { CUSTOM_RINGTONE_ID } from "shared/ringtones";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { RingtonesSettings } from "./RingtonesSettings";

const meta = {
	component: RingtonesSettings,
	parameters: {
		electron: {
			"ringtone.getCustom": () => null,
			"settings.getNotificationSoundsMuted": () => false,
			"settings.getNotificationVolume": () => 60,
		},
	},
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth }}>
				<StoryElectronTrpcProvider answers={parameters.electron}>
					<Story />
				</StoryElectronTrpcProvider>
			</div>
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

export const Loading: Story = {
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider answers={{}}>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("switch", {
				name: "Notification sounds",
			}),
		).toBeDisabled();
	},
};

export const Muted: Story = {
	parameters: {
		electron: {
			"ringtone.getCustom": () => null,
			"settings.getNotificationSoundsMuted": () => true,
			"settings.getNotificationVolume": () => 60,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("switch", { name: "Notification sounds" }),
		).not.toBeChecked();
		await expect(canvas.queryByText("Volume")).toBeNull();
	},
};

export const MacUsesSystemVolume: Story = {
	parameters: {
		electron: {
			"ringtone.getCustom": () => null,
			"settings.getNotificationSoundsMuted": () => false,
			"settings.getNotificationVolume": () => 60,
			"window.getPlatform": () => "darwin",
			"permissions.getNotificationAuthorization": () => "authorized",
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("switch", { name: "Notification sounds" }),
		).toBeChecked();
		await canvas.findByRole("button", { name: /^(?!Play ).*Shamisen/ });
		await expect(canvas.queryByText("Volume")).toBeNull();
		await expect(canvas.queryByText("Not granted")).toBeNull();
	},
};

export const MacNotificationsNotAllowed: Story = {
	parameters: {
		electron: {
			"ringtone.getCustom": () => null,
			"settings.getNotificationSoundsMuted": () => false,
			"settings.getNotificationVolume": () => 60,
			"window.getPlatform": () => "darwin",
			"permissions.getNotificationAuthorization": () => "notDetermined",
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Not granted");
		await canvas.findByRole("button", { name: "Open settings" });
		await canvas.findByRole("combobox", { name: "Volume" });
	},
};

export const VolumeMaximum: Story = {
	parameters: {
		electron: {
			"ringtone.getCustom": () => null,
			"settings.getNotificationSoundsMuted": () => false,
			"settings.getNotificationVolume": () => 100,
			"window.getPlatform": () => "linux",
		},
	},
	play: async ({ canvasElement }) => {
		const volume = await within(canvasElement).findByRole("combobox", {
			name: "Volume",
		});
		await waitFor(() => expect(volume).toBeEnabled());
		await expect(volume).toHaveTextContent(/^Maximum\s*\(100%\)$/);
	},
};

export const VolumeZeroFromCli: Story = {
	parameters: {
		electron: {
			"ringtone.getCustom": () => null,
			"settings.getNotificationSoundsMuted": () => false,
			"settings.getNotificationVolume": () => 0,
			"window.getPlatform": () => "linux",
		},
	},
	play: async ({ canvasElement }) => {
		const volume = await within(canvasElement).findByRole("combobox", {
			name: "Volume",
		});
		await waitFor(() => expect(volume).toBeEnabled());
		await expect(volume).toHaveTextContent(/^Custom\s*\(0%\)$/);
	},
};

export const CustomAudioLongNameNarrow: Story = {
	beforeEach: () => {
		const previous = useRingtoneStore.getState().selectedRingtoneId;
		useRingtoneStore.setState({ selectedRingtoneId: CUSTOM_RINGTONE_ID });
		return () => useRingtoneStore.setState({ selectedRingtoneId: previous });
	},
	parameters: {
		paneWidth: 316,
		electron: {
			"ringtone.getCustom": () => ({
				id: CUSTOM_RINGTONE_ID,
				name: "Studio take 14 - final final mastered version for the release build",
				description: "Imported from your local machine",
				emoji: "🎧",
			}),
			"settings.getNotificationSoundsMuted": () => false,
			"settings.getNotificationVolume": () => 60,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = await canvas.findByRole("button", {
			name: /^(?!Play ).*Studio take 14/,
		});
		await expect(row).toHaveAttribute("aria-pressed", "true");
		expectInsideBox(row);
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		await expect(
			canvas.getByRole("button", { name: "Replace custom audio" }),
		).toBeVisible();
	},
};
