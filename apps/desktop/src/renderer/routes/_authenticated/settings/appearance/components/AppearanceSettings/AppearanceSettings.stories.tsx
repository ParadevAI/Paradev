import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { useMarkdownPreferencesStore } from "renderer/stores/markdown-preferences";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { SETTING_ITEM_ID } from "../../../utils/settings-search";
import { AppearanceSettings } from "./AppearanceSettings";

const DEFAULT_FONTS = {
	terminalFontFamily: null,
	terminalFontSize: null,
	terminalLineHeight: null,
	terminalLetterSpacing: null,
	terminalFontWeight: null,
	terminalLigatures: null,
	terminalMinimumContrast: null,
	terminalCursorStyle: null,
	terminalCursorBlink: null,
	editorFontFamily: null,
	editorFontSize: null,
	editorLineHeight: null,
	editorLetterSpacing: null,
	editorFontWeight: null,
	editorLigatures: null,
};

const meta = {
	component: AppearanceSettings,
	args: { visibleItems: null },
	beforeEach: () => {
		useMarkdownPreferencesStore.setState({ wrapCodeBlocks: false });
	},
	parameters: {
		electron: {
			"settings.getLanguage": () => null,
			"settings.getFontSettings": () => DEFAULT_FONTS,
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
} satisfies Meta<typeof AppearanceSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", { name: "Appearance" }),
		).toBeVisible();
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
};

export const SearchFiltered: Story = {
	args: { visibleItems: [SETTING_ITEM_ID.APPEARANCE_MARKDOWN] },
};

export const WrapCodeBlocks: Story = {
	args: { visibleItems: [SETTING_ITEM_ID.APPEARANCE_CODE_BLOCK_WRAP] },
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("switch", {
			name: "Wrap code blocks",
		});
		await expect(toggle).toHaveAttribute("aria-checked", "false");
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute("aria-checked", "true");
		await expect(useMarkdownPreferencesStore.getState().wrapCodeBlocks).toBe(
			true,
		);
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 316 },
	play: async ({ canvasElement }) => {
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		await waitFor(() => expect(pane.textContent).toContain("Theme"));
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
