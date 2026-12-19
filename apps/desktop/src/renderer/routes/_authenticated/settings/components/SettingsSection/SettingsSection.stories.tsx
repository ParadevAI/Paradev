import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { Switch } from "@superset/ui/switch";
import { HiOutlineCommandLine } from "react-icons/hi2";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { useSettingsStore } from "renderer/stores/settings-state";
import { expect, within } from "storybook/test";
import { SettingsRow } from "../SettingsRow";
import { SettingsSection } from "./SettingsSection";

const SETTINGS_PANE_AT_MIN_WINDOW_PX = 316;

const meta = {
	component: SettingsSection,
	args: {
		title: "App",
		children: (
			<div className="divide-y divide-border rounded-lg border border-border px-4">
				<SettingsRow
					label="Confirm before quitting"
					hint="Show a confirmation dialog when quitting the app"
				>
					<Switch aria-label="Confirm before quitting" />
				</SettingsRow>
				<SettingsRow
					label="Resource monitor"
					hint="Show CPU and memory usage in the top bar"
				>
					<Switch aria-label="Resource monitor" />
				</SettingsRow>
			</div>
		),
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
} satisfies Meta<typeof SettingsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithDescriptionAndAction: Story = {
	args: {
		title: "Terminal scripts",
		icon: <HiOutlineCommandLine className="size-4" />,
		description: "Commands that run when a workspace opens",
		action: (
			<Button size="sm" variant="outline">
				Add script
			</Button>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", { name: "Terminal scripts" }),
		).toBeVisible();
	},
};

export const SearchMatch: Story = {
	args: { description: "Preferences for the whole app" },
	beforeEach: () => {
		useSettingsStore.setState({ searchQuery: "app" });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const heading = canvas.getByRole("heading", { name: "App" });
		const description = canvas.getByText(/Preferences for the whole/);
		await expect(heading.querySelector("mark")?.textContent).toBe("App");
		await expect(description.querySelector("mark")?.textContent).toBe("app");
	},
};

export const LongTitleNarrow: Story = {
	args: {
		title: "Agents, workspaces and everything that opens when you start one",
		description:
			"Where new agent sessions open, how the chat composer sends, and what the Changes view does",
		action: (
			<Button size="sm" variant="outline">
				Reset section
			</Button>
		),
	},
	parameters: { paneWidth: SETTINGS_PANE_AT_MIN_WINDOW_PX },
	play: async ({ canvasElement }) => {
		const heading = within(canvasElement).getByRole("heading");
		await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
	},
};
