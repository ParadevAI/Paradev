import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, waitFor, within } from "storybook/test";
import { FilesSettings } from "./FilesSettings";

const meta = {
	component: FilesSettings,
	args: { visibleItems: null },
	parameters: {
		electron: { "settings.getFileAutoSave": () => "afterDelay" },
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
} satisfies Meta<typeof FilesSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const autoSave = within(canvasElement).getByRole("combobox", {
			name: "Auto Save",
		});
		await waitFor(() => expect(autoSave).toBeEnabled());
		await expect(autoSave).toHaveTextContent("After delay (3s)");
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
			within(canvasElement).getByRole("combobox", { name: "Auto Save" }),
		).toBeDisabled();
	},
};

export const SectionSpacing: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const gapBelow = (title: string, next: string) =>
			canvas.getByText(next).getBoundingClientRect().top -
			canvas.getByText(title).getBoundingClientRect().bottom;
		await expect(gapBelow("Opening files", "Sidebar file rows")).toBe(
			gapBelow("Opening pages", "Page links"),
		);
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 316 },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("combobox", { name: "Auto Save" }),
			).toBeEnabled(),
		);
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		expectNoSqueezedText(pane);
	},
};
