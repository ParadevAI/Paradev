import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, waitFor, within } from "storybook/test";
import { BrowserSettings } from "./BrowserSettings";

const meta = {
	component: BrowserSettings,
	args: { visibleItems: null },
	parameters: {
		electron: {
			"settings.getBrowserHomepageUrl": () => "https://docs.paradev.com",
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
} satisfies Meta<typeof BrowserSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const homepage = within(canvasElement).getByLabelText("Browser homepage");
		await waitFor(() =>
			expect(homepage).toHaveValue("https://docs.paradev.com"),
		);
	},
};

export const EmptyHomepage: Story = {
	parameters: {
		electron: { "settings.getBrowserHomepageUrl": () => null },
	},
	play: async ({ canvasElement }) => {
		const homepage = within(canvasElement).getByLabelText("Browser homepage");
		await waitFor(() => expect(homepage).toBeEnabled());
		await expect(homepage).toHaveValue("");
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
			within(canvasElement).getByLabelText("Browser homepage"),
		).toBeDisabled();
	},
};

export const Narrow: Story = {
	parameters: {
		paneWidth: 316,
		electron: {
			"settings.getBrowserHomepageUrl": () =>
				"https://staging.internal.paradev-preview.example.com/dashboard/overview?team=platform-infrastructure",
		},
	},
	play: async ({ canvasElement }) => {
		const homepage = within(canvasElement).getByLabelText("Browser homepage");
		await waitFor(() => expect(homepage).toBeEnabled());
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
