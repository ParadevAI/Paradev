import type { Meta, StoryObj } from "@storybook/react-vite";
import { withPierreWorkerPool } from "renderer/lib/storybook/withPierreWorkerPool";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
	withAppTheme,
} from "../../../../utils/chatStoryKit";
import {
	LONG_LINE,
	MANY_LINES,
	NOT_A_PATCH,
	ONE_FILE_PATCH,
	TS_SNIPPET,
	TWO_FILE_PATCH,
	UNBROKEN_WORD,
} from "../../fixtures";
import { FenceCode } from "./FenceCode";

const meta = {
	component: FenceCode,
	decorators: [
		withAppTheme,
		(Story) => (
			<div className="overflow-hidden rounded-xl border border-foreground/[0.08] bg-foreground/[0.04]">
				<Story />
			</div>
		),
		paneOf(640),
		withPierreWorkerPool,
	],
	args: {
		fence: { language: "ts", file: null },
		text: TS_SNIPPET,
		wrap: false,
	},
} satisfies Meta<typeof FenceCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Highlighted: Story = {};

export const PlainText: Story = {
	args: { fence: { language: null, file: null }, text: "bun run test:stories" },
};

export const FileWithoutLanguage: Story = {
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

export const Empty: Story = { args: { text: "" } };

export const OnePatch: Story = {
	args: { fence: { language: "diff", file: null }, text: ONE_FILE_PATCH },
};

export const TwoFilePatch: Story = {
	args: { fence: { language: "diff", file: null }, text: TWO_FILE_PATCH },
};

export const DiffThatIsNotAPatch: Story = {
	args: { fence: { language: "diff", file: null }, text: NOT_A_PATCH },
};

export const ManyLines: Story = { args: { text: MANY_LINES } };

export const LongLineScrolls: Story = {
	args: { text: LONG_LINE },
	play: async ({ canvasElement }) => {
		await expectNoPageScroll(canvasElement);
	},
};

export const LongLineWrapped: Story = {
	args: { text: LONG_LINE, wrap: true },
};

export const UnbrokenWordWrappedNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		fence: { language: null, file: null },
		text: UNBROKEN_WORD,
		wrap: true,
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, pane.children);
		await expectNoPageScroll(canvasElement);
	},
};

export const Wide: Story = {
	decorators: [paneOf(WIDE_PANE)],
	args: { text: LONG_LINE },
};
