import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	LONG_PROMPT,
	PROMPTS,
	prompt,
	queueOf,
	UNBROKEN_PROMPT,
	withPaste,
} from "./fixtures";
import { WorkDrawer } from "./WorkDrawer";

const meta = {
	component: WorkDrawer,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 720 }}>
				<Story />
			</div>
		),
	],
	args: { queue: queueOf(PROMPTS), onExit: fn() },
} satisfies Meta<typeof WorkDrawer>;

export default meta;
type Story = StoryObj<typeof meta>;

const drawer = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-work-drawer]") ?? canvasElement;

export const Queued: Story = {
	play: async ({ args, canvasElement }) => {
		const last = within(canvasElement).getByRole("option", {
			name: "Explain what you changed",
		});
		await expectReachableByTab(last, 12);
		await userEvent.keyboard("{Enter}");
		await expect(args.queue?.steer).toHaveBeenCalledWith("q3");
		await expect(args.onExit).toHaveBeenCalledWith("composer");
	},
};

export const OnePrompt: Story = {
	args: {
		queue: queueOf([prompt("q1", "Also add a test for the empty state")]),
	},
};

export const Collapsed: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: (name) => name.startsWith(i18n._(msg({ message: "Queued" }))),
			}),
		);
		await waitFor(() =>
			expect(within(canvasElement).queryAllByRole("option")).toHaveLength(0),
		);
	},
};

export const PausedByInterrupt: Story = {
	args: { queue: queueOf(PROMPTS, { paused: true }) },
};

export const PausedByShutdown: Story = {
	args: {
		queue: queueOf(PROMPTS, { paused: true, pausedByShutdown: true }),
	},
};

export const PausedByLimit: Story = {
	args: { queue: queueOf(PROMPTS, { paused: true, pausedByLimit: true }) },
};

export const LimitNoticeSpeaksForQueue: Story = {
	args: {
		queue: queueOf(PROMPTS, { paused: true, pausedByLimit: true }),
		notice: (
			<div className="px-3 py-2 text-sm">5-hour limit reached · Sonnet 5.5</div>
		),
	},
};

export const NoticeOnly: Story = {
	args: {
		queue: queueOf([]),
		notice: (
			<div className="px-3 py-2 text-sm">5-hour limit reached · Sonnet 5.5</div>
		),
	},
};

export const Sending: Story = {
	args: {
		queue: queueOf(PROMPTS.slice(0, 1), {
			sending: [prompt("s1", "Send this one too")],
		}),
	},
};

export const NotActionable: Story = {
	args: { queue: queueOf(PROMPTS, { actionable: false, paused: true }) },
};

export const Empty: Story = { args: { queue: queueOf([]) } };

export const LongPrompts: Story = {
	args: {
		queue: queueOf([
			prompt("q1", LONG_PROMPT),
			prompt("q2", UNBROKEN_PROMPT),
			prompt("q3", withPaste(LONG_PROMPT, "line one\nline two\nline three")),
		]),
	},
	play: async ({ canvasElement }) => expectSoundLayout(drawer(canvasElement)),
};

export const ManyPrompts: Story = {
	args: {
		queue: queueOf(
			Array.from({ length: 24 }, (_, index) =>
				prompt(`q${index}`, `Step ${index + 1}: ${LONG_PROMPT}`),
			),
			{ paused: true },
		),
	},
	play: async ({ canvasElement }) => expectSoundLayout(drawer(canvasElement)),
};

/** Known bug: the paused reason truncates to a few letters at this width. */
export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: {
		queue: queueOf([prompt("q1", LONG_PROMPT), prompt("q2", UNBROKEN_PROMPT)], {
			paused: true,
			pausedByShutdown: true,
		}),
	},
	play: async ({ canvasElement }) => {
		expectInsideBox(drawer(canvasElement));
		expectNoPageScroll();
	},
};

export const Wide: Story = {
	parameters: { paneWidth: 1200 },
	args: LongPrompts.args,
	play: async ({ canvasElement }) => expectSoundLayout(drawer(canvasElement)),
};
