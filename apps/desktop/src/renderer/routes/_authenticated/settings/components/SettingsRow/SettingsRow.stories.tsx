import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { Switch } from "@superset/ui/switch";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { useSettingsStore } from "renderer/stores/settings-state";
import { expect, fn, within } from "storybook/test";
import { WorktreeLocationPicker } from "../WorktreeLocationPicker";
import { SettingsRow } from "./SettingsRow";

const SETTINGS_PANE_AT_MIN_WINDOW_PX = 316;

const meta = {
	component: SettingsRow,
	args: {
		label: "Copy on select",
		hint: "Selecting text in a terminal copies it to the clipboard right away",
		htmlFor: "copy-on-select",
		children: <Switch id="copy-on-select" />,
	},
	beforeEach: () => {
		useSettingsStore.setState({ searchQuery: "" });
	},
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SettingsRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("switch", { name: "Copy on select" }),
		).toBeVisible();
	},
};

export const NoHint: Story = {
	args: { hint: undefined },
};

export const SearchMatch: Story = {
	beforeEach: () => {
		useSettingsStore.setState({ searchQuery: "clipboard" });
	},
	play: async ({ canvasElement }) => {
		const mark = canvasElement.querySelector("mark");
		await expect(mark?.textContent?.toLowerCase()).toBe("clipboard");
	},
};

export const LongTextNarrow: Story = {
	args: {
		label: "Background terminal memory for every workspace on this device",
		hint: "How many hidden terminals stay fully loaded; older ones keep running but reload their last 1,000 lines when reopened",
		children: (
			<Button size="sm" variant="outline">
				Connect
			</Button>
		),
	},
	parameters: { paneWidth: SETTINGS_PANE_AT_MIN_WINDOW_PX },
	play: async ({ canvasElement }) => {
		const label = within(canvasElement).getByText(/^Background terminal/);
		await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
		expectNoSqueezedText(canvasElement);
	},
};

export const WideControlNarrow: Story = {
	args: {
		label: "Worktree location",
		hint: "Base directory for new worktrees on this device.",
		children: (
			<WorktreeLocationPicker
				currentPath="/Users/alexandra.konstantinopoulou/.paradev/worktrees"
				fallbackPath={null}
				hostUrl="http://127.0.0.1:51741"
				hostName="this device"
				isRemoteTarget={false}
				onSelect={fn()}
				onReset={fn()}
			/>
		),
	},
	parameters: { paneWidth: SETTINGS_PANE_AT_MIN_WINDOW_PX },
	play: async ({ canvasElement }) => {
		const label = within(canvasElement).getByText("Worktree location");
		await expect(label.scrollWidth).toBeGreaterThan(0);
		await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
	},
};
