import type { Meta, StoryObj } from "@storybook/react-vite";
import { within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/chatStoryKit";
import { FenceLanguage } from "./FenceLanguage";

const meta = {
	component: FenceLanguage,
	decorators: [paneOf(400)],
	args: { language: "ts" },
} satisfies Meta<typeof FenceLanguage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const KnownLanguage: Story = {};

export const Python: Story = { args: { language: "python" } };

export const UnknownLanguage: Story = { args: { language: "zig" } };

export const Unmarked: Story = { args: { language: null } };

export const LongUnknownLanguageNarrow: Story = {
	decorators: [paneOf(NARROW_PANE / 4)],
	args: { language: "x-company-internal-configuration-language-v2" },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByText(/./));
		await expectNoPageScroll(canvasElement);
	},
};
