import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { useSettingsStore } from "renderer/stores/settings-state";
import { expect, waitFor, within } from "storybook/test";
import { SETTING_ITEM_ID } from "../../../utils/settings-search";
import { BehaviorSettings } from "./BehaviorSettings";

const ANSWERS = {
	"settings.getConfirmOnQuit": () => true,
	"settings.getShowResourceMonitor": () => false,
	"settings.getTelemetryState": () => ({ enabled: true, doNotTrack: false }),
	"window.getPlatform": () => "darwin",
};

const meta = {
	component: BehaviorSettings,
	args: { visibleItems: null },
	parameters: { electron: ANSWERS },
	beforeEach: () => {
		useSettingsStore.setState({ searchQuery: "" });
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
} satisfies Meta<typeof BehaviorSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const confirm = canvas.getByRole("switch", {
			name: "Confirm before quitting",
		});
		await waitFor(() => expect(confirm).toBeEnabled());
		await expect(confirm).toBeChecked();
		await expect(
			canvas.getByRole("switch", { name: "Resource monitor" }),
		).not.toBeChecked();
		await expect(
			await canvas.findByRole("combobox", {
				name: "On-device dictation language",
			}),
		).toHaveTextContent("System default");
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
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("switch", { name: "Confirm before quitting" }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("switch", { name: "Resource monitor" }),
		).toBeDisabled();
	},
};

export const DoNotTrack: Story = {
	parameters: {
		electron: {
			...ANSWERS,
			"settings.getTelemetryState": () => ({ enabled: true, doNotTrack: true }),
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/Off because DO_NOT_TRACK/),
		).toBeVisible();
		await expect(
			canvas.getByRole("switch", { name: "Share usage data" }),
		).not.toBeChecked();
	},
};

export const SearchFiltered: Story = {
	args: {
		visibleItems: [
			SETTING_ITEM_ID.BEHAVIOR_CONFIRM_QUIT,
			SETTING_ITEM_ID.BEHAVIOR_TELEMETRY,
		],
	},
	beforeEach: () => {
		useSettingsStore.setState({ searchQuery: "quit" });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByRole("heading", { name: "Agents and workspaces" }),
		).toBeNull();
		await expect(
			canvas.getByRole("switch", { name: "Confirm before quitting" }),
		).toBeVisible();
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 316 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole("switch", { name: "Confirm before quitting" }),
			).toBeEnabled(),
		);
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
