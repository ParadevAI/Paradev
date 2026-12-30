import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, waitFor, within } from "storybook/test";
import { SETTING_ITEM_ID } from "../../../utils/settings-search";
import { TerminalSettings } from "./TerminalSettings";

// Terminal scripts and the daemon read the host service, which a story does not have; PresetsTable has its own story.
const LOCAL_SETTINGS = [
	SETTING_ITEM_ID.TERMINAL_BACKGROUND_LIMIT,
	SETTING_ITEM_ID.TERMINAL_COPY_ON_SELECT,
	SETTING_ITEM_ID.TERMINAL_CLOSE_CONFIRM,
];

const meta = {
	component: TerminalSettings,
	args: { visibleItems: LOCAL_SETTINGS },
	parameters: {
		electron: {
			"settings.getTerminalParkedRuntimeCap": () => 12,
			"settings.getTerminalCopyOnSelect": () => true,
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
} satisfies Meta<typeof TerminalSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const cap = canvas.getByLabelText("Background terminal memory");
		await waitFor(() => expect(cap).toBeEnabled());
		await expect(cap).toHaveValue(12);
		await expect(
			canvas.getByRole("switch", { name: "Copy on select" }),
		).toBeChecked();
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
			canvas.getByLabelText("Background terminal memory"),
		).toBeDisabled();
		await expect(
			canvas.getByRole("switch", { name: "Copy on select" }),
		).toBeDisabled();
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 316 },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				within(canvasElement).getByLabelText("Background terminal memory"),
			).toBeEnabled(),
		);
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
