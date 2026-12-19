import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeXml, Maximize2, WrapText } from "lucide-react";
import { expect, fn, within } from "storybook/test";
import {
	expectInside,
	expectMinWidth,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
} from "../../../../utils/chatStoryKit";
import { LONG_PATH } from "../../fixtures";
import { FenceButton } from "../FenceButton";
import { FenceHeader } from "./FenceHeader";

const actions = (
	<>
		<FenceButton icon={CodeXml} label="Show code" onClick={fn()} />
		<FenceButton icon={WrapText} label="Wrap lines" onClick={fn()} />
		<FenceButton icon={Maximize2} label="Open full screen" onClick={fn()} />
	</>
);

const longFile = {
	path: LONG_PATH,
	fileName: "exponentialBackoffWithJitterAndCeiling.ts",
	href: `${LONG_PATH}:1`,
};

const meta = {
	component: FenceHeader,
	decorators: [paneOf(480)],
	args: { fence: { language: "ts", file: null }, actions },
} satisfies Meta<typeof FenceHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Language: Story = {};

export const Unmarked: Story = {
	args: { fence: { language: null, file: null } },
};

export const File: Story = {
	args: {
		fence: {
			language: null,
			file: {
				path: "src/relay/reconnect.ts",
				fileName: "reconnect.ts",
				href: "src/relay/reconnect.ts:1",
			},
		},
	},
};

export const NoActions: Story = {
	args: { actions: null },
};

export const LongPathNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { fence: { language: null, file: longFile } },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const buttons = within(pane).getAllByRole("button");
		await expectInside(pane, [...buttons, within(pane).getByTitle(LONG_PATH)]);
		await expectMinWidth(within(pane).getByTitle(LONG_PATH), 80);
		await expect(buttons).toHaveLength(3);
		await expectNoPageScroll(canvasElement);
	},
};

export const LongPathWide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { fence: { language: null, file: longFile } },
};
