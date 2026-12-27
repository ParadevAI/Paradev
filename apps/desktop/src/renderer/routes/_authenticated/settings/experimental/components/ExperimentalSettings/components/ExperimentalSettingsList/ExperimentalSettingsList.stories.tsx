import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, waitFor, within } from "storybook/test";
import { SETTING_ITEM_ID } from "../../../../../utils/settings-search";
import { ExperimentalSettingsList } from "./ExperimentalSettingsList";

const meta = {
	component: ExperimentalSettingsList,
	args: { visibleItems: null, isV2OnlyUser: false },
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth }}>
				<StoryElectronTrpcProvider
					answers={{ "settings.getWaitForSetupBeforeAgent": () => true }}
				>
					<Story />
				</StoryElectronTrpcProvider>
			</div>
		),
		(Story) => (
			<StoryRouter initialPath="/settings/experimental">
				<Story />
			</StoryRouter>
		),
	],
} satisfies Meta<typeof ExperimentalSettingsList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Open importer",
			}),
		).toBeVisible();
	},
};

export const V2OnlyUser: Story = {
	args: { isV2OnlyUser: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("heading", { name: "Experimental" });
		await expect(
			canvas.queryByRole("button", { name: "Open importer" }),
		).toBeNull();
	},
};

export const SearchFiltered: Story = {
	args: { visibleItems: [SETTING_ITEM_ID.EXPERIMENTAL_WORKSPACE_AGENTS] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("switch", { name: "Workspace agents" }),
		).toBeVisible();
		await expect(canvas.getAllByRole("switch")).toHaveLength(1);
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 316 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getAllByRole("switch").length).toBeGreaterThan(1),
		);
		const pane = canvasElement.querySelector("div");
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
