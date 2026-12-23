import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	NARROW_PANE_PX,
	Pane,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { TruncateStart } from "./TruncateStart";

const LONG_PATH =
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/components/Transcript/Transcript.tsx";

const meta = {
	component: TruncateStart,
	args: { children: "src/checkout/AddressForm.tsx", className: "text-sm" },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 480}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof TruncateStart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ShortPath: Story = {};

/** The start is cut, so the file name stays in view. */
export const LongPathNarrow: Story = {
	args: { children: LONG_PATH, title: LONG_PATH },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const text = pane.firstElementChild as HTMLElement;
		await expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
		expectContentInside(pane);
		expectNoPageScroll();
	},
};

export const LongPathWide: Story = {
	args: { children: LONG_PATH, title: LONG_PATH },
	parameters: { paneWidth: WIDE_PANE_PX },
};

/** Punctuation at the edges keeps its place under right-to-left layout. */
export const LeadingDotPath: Story = {
	args: { children: ".github/workflows/deploy-desktop-canary.yml" },
	parameters: { paneWidth: NARROW_PANE_PX },
};

export const OneUnbrokenWord: Story = {
	args: {
		children:
			"averyveryverylongidentifierwithoutanyslashesorspacesthatkeepsgoingpasttheedge",
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
	},
};
