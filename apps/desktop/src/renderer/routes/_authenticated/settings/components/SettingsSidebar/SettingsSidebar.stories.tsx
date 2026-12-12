import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { useSettingsStore } from "renderer/stores/settings-state";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { SettingsSidebar } from "./SettingsSidebar";

const meta = {
	component: SettingsSidebar,
	beforeEach: () => {
		useSettingsStore.setState({ searchQuery: "" });
	},
	decorators: [
		(Story) => (
			<div className="flex h-[760px]">
				<Story />
			</div>
		),
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{ "window.getPlatform": () => "darwin" }}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
		(Story) => (
			<StoryRouter initialPath="/settings/appearance">
				<Story />
			</StoryRouter>
		),
	],
} satisfies Meta<typeof SettingsSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ActiveSection: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const appearance = await canvas.findByRole("link", { name: "Appearance" });
		await expect(appearance.className).toContain("bg-fill-selected");
		const terminal = canvas.getByRole("link", { name: "Terminal" });
		await expect(terminal.className).not.toContain("bg-fill-selected");
	},
};

export const SearchCounts: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			await canvas.findByPlaceholderText("Search settings..."),
			"font",
		);
		const appearance = await canvas.findByRole("link", {
			name: /^Appearance \d+$/,
		});
		await expect(appearance).toBeVisible();
		await waitFor(() =>
			expect(canvas.queryByRole("link", { name: /^Billing/ })).toBeNull(),
		);
	},
};

export const SearchNoMatch: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			await canvas.findByPlaceholderText("Search settings..."),
			"zzqx",
		);
		await waitFor(() => expect(canvas.queryByRole("navigation")).toBeNull());
	},
};
