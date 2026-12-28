import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import { withPierreWorkerPool } from "renderer/lib/storybook/withPierreWorkerPool";
import { useMarkdownPreferencesStore } from "renderer/stores/markdown-preferences";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../providers/ChatPaneActionsProvider";
import {
	expectInside,
	expectMinWidth,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
	withAppTheme,
} from "../../utils/chatStoryKit";
import { ChatCodeBlock } from "./ChatCodeBlock";
import {
	fence,
	HTML_PAGE,
	LONG_LINE,
	LONG_PATH,
	MANY_LINES,
	MERMAID_BROKEN,
	MERMAID_FLOW,
	NOT_A_PATCH,
	ONE_FILE_PATCH,
	TS_SNIPPET,
	TWO_FILE_PATCH,
	UNBROKEN_WORD,
} from "./fixtures";

function FencedReply({
	complete = true,
	markdown,
	openLink,
}: {
	markdown: string;
	complete?: boolean;
	openLink?: OpenLink;
}) {
	return (
		<ChatPaneActionsProvider openLink={openLink}>
			<ChatMarkdown complete={complete} components={{ code: ChatCodeBlock }}>
				{markdown}
			</ChatMarkdown>
		</ChatPaneActionsProvider>
	);
}

const meta = {
	component: FencedReply,
	decorators: [withAppTheme, paneOf(640), withPierreWorkerPool],
	beforeEach: () => {
		useMarkdownPreferencesStore.setState({ wrapCodeBlocks: false });
	},
	args: { markdown: fence("ts", TS_SNIPPET) },
} satisfies Meta<typeof FencedReply>;

export default meta;
type Story = StoryObj<typeof meta>;

const card = (canvasElement: HTMLElement) => {
	const element = canvasElement.querySelector("[data-chat-code-block]");
	if (!element) throw new Error("no code block");
	return element;
};

async function expectHeaderFits(canvasElement: HTMLElement) {
	const block = card(canvasElement);
	await expectInside(storyPane(canvasElement), [block]);
	await expectInside(block, block.querySelectorAll("button, span, img"));
	await expectNoPageScroll(canvasElement);
}

export const Language: Story = {};

export const PlainText: Story = {
	args: { markdown: fence("", "bun run test:stories") },
};

export const UnknownLanguage: Story = {
	args: { markdown: fence("zig", 'const std = @import("std");') },
};

export const EmptyFence: Story = {
	args: { markdown: fence("ts", "") },
};

export const CitedFileOpens: Story = {
	args: {
		markdown: fence("994:1002:src/harness/AcpAdapter.ts", TS_SNIPPET),
		openLink: fn<OpenLink>(() => true),
	},
	play: async ({ args, canvasElement }) => {
		const path = within(canvasElement).getByRole("button", {
			name: "src/harness/AcpAdapter.ts",
		});
		path.focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.openLink).toHaveBeenCalledWith(
			"src/harness/AcpAdapter.ts:994",
			expect.anything(),
		);
	},
};

export const CitedFileWithoutWorkspace: Story = {
	args: { markdown: fence("994:1002:src/harness/AcpAdapter.ts", TS_SNIPPET) },
};

export const LanguageAndPath: Story = {
	args: { markdown: fence("ts:src/relay/reconnect.ts", TS_SNIPPET) },
};

export const OnePatch: Story = {
	args: { markdown: fence("diff", ONE_FILE_PATCH) },
};

export const TwoFilePatch: Story = {
	args: { markdown: fence("diff", TWO_FILE_PATCH) },
};

export const DiffThatIsNotAPatch: Story = {
	args: { markdown: fence("diff", NOT_A_PATCH) },
};

export const Mermaid: Story = {
	args: { markdown: fence("mermaid", MERMAID_FLOW) },
};

export const MermaidCannotDraw: Story = {
	args: { markdown: fence("mermaid", MERMAID_BROKEN) },
};

export const Html: Story = {
	args: { markdown: fence("html", HTML_PAGE) },
};

export const HtmlStillStreaming: Story = {
	args: {
		markdown: `\`\`\`html\n${HTML_PAGE}`,
		complete: false,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("button", { name: "Wrap lines" });
		await expect(
			canvas.queryByRole("button", { name: "Copy code" }),
		).toBeNull();
	},
};

export const ManyLines: Story = {
	args: { markdown: fence("ts", MANY_LINES) },
};

export const LongLineScrolls: Story = {
	args: { markdown: fence("ts", LONG_LINE) },
	play: async ({ canvasElement }) => {
		await expectHeaderFits(canvasElement);
	},
};

export const LongLineWrapped: Story = {
	args: { markdown: fence("ts", LONG_LINE) },
	play: async ({ canvasElement }) => {
		const wrap = within(canvasElement).getByRole("button", {
			name: "Wrap lines",
		});
		await userEvent.click(wrap);
		await expect(wrap).toHaveAttribute("aria-pressed", "true");
		await expectHeaderFits(canvasElement);
	},
};

export const UnbrokenWordNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { markdown: fence("txt", UNBROKEN_WORD) },
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const code = [...card(canvasElement).querySelectorAll("*")]
				.map((element) => element.shadowRoot?.querySelector("pre"))
				.find(Boolean);
			expect(code?.innerText).toContain(UNBROKEN_WORD);
			expect(code?.getBoundingClientRect().height).toBeGreaterThan(0);
		});
		await expectHeaderFits(canvasElement);
	},
};

export const LongPathNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		markdown: fence(`12:40:${LONG_PATH}`, TS_SNIPPET),
		openLink: fn<OpenLink>(() => true),
	},
	play: async ({ canvasElement }) => {
		await expectHeaderFits(canvasElement);
		const path = within(canvasElement).getByRole("button", {
			name: LONG_PATH,
		});
		await expectMinWidth(path, 80);
		await userEvent.tab();
		await expect(path).toHaveFocus();
	},
};

export const HtmlNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		markdown: fence(`html:${LONG_PATH.replace(".ts", ".html")}`, HTML_PAGE),
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", { name: /^Zoom/ }),
			).toBeVisible(),
		);
		await expectHeaderFits(canvasElement);
	},
};

export const MermaidNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { markdown: fence("mermaid", MERMAID_FLOW) },
	play: async ({ canvasElement }) => {
		await expectInside(storyPane(canvasElement), [card(canvasElement)]);
		await expectNoPageScroll(canvasElement);
	},
};

export const Wide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { markdown: fence(`ts:${LONG_PATH}`, LONG_LINE) },
};
