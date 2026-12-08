import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Notice } from "@superset/chat/protocol";
import {
	expectBreaksAtSeparators,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { NoticeRow } from "./NoticeRow";

function notice(noticeKind: Notice["noticeKind"], text?: string): Notice {
	return {
		id: `notice-${noticeKind}`,
		kind: "notice",
		noticeKind,
		startedAtMs: STORY_TIME_MS,
		...(text === undefined ? {} : { text }),
	};
}

const LONG_TEXT =
	"The conversation was compacted to stay inside the model's context window. Earlier tool output, file reads and the long test log from the first attempt were summarized, so the agent may ask again for details it saw before.";
const LONG_PATH =
	"Config changed: /Users/dev/workplace/monorepo/apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/settings/agents/claude/settings.local.json";

const meta = {
	component: NoticeRow,
	args: { item: notice("info", "Switched to plan mode") },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof NoticeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = { tags: ["screenshot"] };

export const Compaction: Story = {
	args: { item: notice("compaction", "Conversation compacted") },
};

export const ConfigChange: Story = {
	args: { item: notice("config_change", "Model changed to Opus") },
};

export const ErrorNotice: Story = {
	args: {
		item: notice(
			"error",
			"The agent stopped: rate limit reached for this hour",
		),
	},
};

/** With no text, the row shows the notice kind. */
export const NoText: Story = {
	args: { item: notice("compaction") },
	play: async ({ canvasElement }) => {
		await expect(storyPane(canvasElement).textContent).toBe("compaction");
	},
};

export const LongTextNarrow: Story = {
	tags: ["screenshot"],
	args: { item: notice("compaction", LONG_TEXT) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

/** A long path wraps inside the pane. */
export const LongPathNarrow: Story = {
	args: { item: notice("error", LONG_PATH) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		expectSoundLayout(pane);
		expectBreaksAtSeparators(pane);
	},
};

export const LongTextWide: Story = {
	args: { item: notice("info", LONG_TEXT) },
	parameters: { paneWidth: WIDE_PANE_PX },
};

/** Chinese has no spaces: the sentence wraps at any character and the path still breaks after `/`. */
export const LongPathChineseNarrow: Story = {
	args: {
		item: notice(
			"error",
			"配置已更改，请检查/Users/dev/workplace/monorepo/apps/desktop/src/renderer/routes/_authenticated/settings.local.json文件中的设置是否正确，然后重新启动代理。",
		),
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		expectSoundLayout(pane);
		expectBreaksAtSeparators(pane);
	},
};

/** A token of thousands of characters wraps inside the pane and adds no break elements. */
export const HugeTokenNarrow: Story = {
	args: { item: notice("error", `Missing: ${"dir/".repeat(1000)}end`) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		expectContentInside(pane);
		expectNoPageScroll();
		await expect(pane.querySelectorAll("wbr")).toHaveLength(0);
	},
};
