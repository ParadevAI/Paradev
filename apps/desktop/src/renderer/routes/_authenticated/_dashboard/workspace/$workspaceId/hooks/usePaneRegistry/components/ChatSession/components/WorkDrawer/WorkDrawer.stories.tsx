import { msg, plural } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UserMessage } from "@superset/chat/protocol";
import { i18n } from "@superset/i18n";
import { useRef, useState } from "react";
import {
	expectInsideBox,
	expectNoSqueezedText,
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	LONG_PROMPT,
	MULTI_LINE_PROMPT,
	PROMPTS,
	prompt,
	queueOf,
	TWELVE_PROMPTS,
	UNBROKEN_PROMPT,
	withAttachment,
	withPaste,
} from "./fixtures";
import { expectRowActionsShown } from "./utils/expectRowActionsShown";
import { WorkDrawer } from "./WorkDrawer";

const meta = {
	component: WorkDrawer,
	decorators: [
		(Story, { parameters }) => (
			<div data-pane style={{ width: parameters.paneWidth ?? 720 }}>
				<Story />
				<div className="px-6 pt-1">
					<div className="h-14 rounded-2xl bg-card ring-1 ring-border" />
				</div>
			</div>
		),
	],
	args: { queue: queueOf(PROMPTS), onExit: fn() },
} satisfies Meta<typeof WorkDrawer>;

export default meta;
type Story = StoryObj<typeof meta>;

const READABLE_PROMPT_PX = 96;

const drawer = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-work-drawer]") ?? canvasElement;

const rowsShareLeftEdge = async (canvasElement: HTMLElement) => {
	const root = drawer(canvasElement);
	const header = root.querySelector("[data-drawer-stop^=header] svg");
	const row = root.querySelector("[role=option] [data-prompt-text]");
	if (!header || !row) throw new Error("header or row text missing");
	await expect(
		Math.abs(
			header.getBoundingClientRect().left - row.getBoundingClientRect().left,
		),
	).toBeLessThanOrEqual(1);
};

export const Queued: Story = {
	play: async ({ args, canvasElement }) => {
		await rowsShareLeftEdge(canvasElement);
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

export const SteerBlocked: Story = {
	args: { queue: { ...queueOf(PROMPTS), steerBlocked: true } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("button", { name: "Steer" })).toBeNull();
		await expect(
			canvas.getAllByRole("button", { name: "Remove queued message" }),
		).toHaveLength(PROMPTS.length);
	},
};

export const TwelvePromptsScroll: Story = {
	args: { queue: queueOf(TWELVE_PROMPTS) },
	play: async ({ canvasElement }) => {
		expectSoundLayout(drawer(canvasElement));
		const scroller = drawer(canvasElement).querySelector(
			"[data-work-drawer-scroller]",
		);
		if (!scroller) throw new Error("scroller missing");
		await expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
	},
};

const expectEveryRowsActions = async (
	canvasElement: HTMLElement,
	steerLabel: "text" | "icon",
	remove: "shown" | "folded" = "shown",
) => {
	for (const row of within(canvasElement).getAllByRole("option")) {
		await expectRowActionsShown(row, steerLabel, remove);
	}
	expectInsideBox(drawer(canvasElement));
};

export const ActionsAtRest: Story = {
	args: {
		queue: queueOf([
			prompt("q1", LONG_PROMPT),
			withAttachment("q2", "Match this screenshot", "settings-page.png"),
			prompt("q3", UNBROKEN_PROMPT),
		]),
	},
	play: ({ canvasElement }) => expectEveryRowsActions(canvasElement, "text"),
};

export const ActionsAtRestGerman: Story = {
	...ActionsAtRest,
	globals: { locale: "de" },
};

const steerTooltipShown = () =>
	waitFor(() =>
		expect(
			within(document.body)
				.getAllByRole("tooltip")
				.some((tip) =>
					tip.textContent?.includes(
						i18n._(msg({ message: "Stop the agent and send this now" })),
					),
				),
		).toBe(true),
	);

export const RowFocused: Story = {
	play: async ({ canvasElement }) => {
		const rows = within(canvasElement).getAllByRole("option");
		const [first, second] = rows;
		if (!first || !second) throw new Error("rows missing");
		first.focus();
		const names = [
			i18n._(msg({ message: "Steer" })),
			i18n._(msg({ message: "Remove queued message" })),
			i18n._(msg({ message: "More actions" })),
		];
		for (const name of names) {
			await userEvent.tab();
			await expect(within(first).getByRole("button", { name })).toHaveFocus();
			if (name === names[0]) await steerTooltipShown();
		}
		await userEvent.tab();
		await expect(drawer(canvasElement).contains(document.activeElement)).toBe(
			false,
		);
		first.focus();
		await userEvent.keyboard("{ArrowDown}");
		await expect(second).toHaveFocus();
		await userEvent.tab();
		await expect(
			within(second).getByRole("button", { name: names[0] }),
		).toHaveFocus();
	},
};

export const ArrowsFromEachAction: Story = {
	play: async ({ canvasElement }) => {
		const [first, second, third] = within(canvasElement).getAllByRole("option");
		if (!first || !second || !third) throw new Error("rows missing");
		for (const name of [
			i18n._(msg({ message: "Steer" })),
			i18n._(msg({ message: "Remove queued message" })),
			i18n._(msg({ message: "More actions" })),
		]) {
			within(second).getByRole("button", { name }).focus();
			await userEvent.keyboard("{ArrowUp}");
			await expect(first).toHaveFocus();
			within(second).getByRole("button", { name }).focus();
			await userEvent.keyboard("{ArrowDown}");
			await expect(third).toHaveFocus();
			await expect(within(document.body).queryByRole("menu")).toBeNull();
		}
	},
};

export const MultiLinePrompt: Story = {
	args: {
		queue: queueOf([
			prompt("q1", MULTI_LINE_PROMPT),
			prompt("q2", "Then run the linter"),
		]),
	},
	play: async ({ canvasElement }) => expectSoundLayout(drawer(canvasElement)),
};

export const WithAttachments: Story = {
	args: {
		queue: queueOf([
			withAttachment(
				"q1",
				"Match the spacing in this screenshot",
				"settings-page.png",
			),
			withAttachment("q2", "", "screenshot-of-the-settings-page.png"),
			prompt("q3", withPaste("Fix this error", "line one\nline two\nline 3")),
		]),
	},
	play: async ({ canvasElement }) => {
		expectSoundLayout(drawer(canvasElement));
		const canvas = within(canvasElement);
		const marks = drawer(canvasElement).querySelectorAll(
			"[data-attachment-count]",
		);
		await expect([...marks].map((mark) => mark.textContent)).toEqual([
			"1",
			"1",
		]);
		await expect(
			canvas.getByRole("option", {
				name: "Match the spacing in this screenshot",
				description: "1 file",
			}),
		).toBeInTheDocument();
	},
};

export const WithAttachments240German: Story = {
	...WithAttachments,
	parameters: { paneWidth: 240 },
	globals: { locale: "de" },
	args: {
		queue: queueOf([
			withAttachment("q1", "Passe den Abstand an", "settings-page.png"),
			{
				...withAttachment("q2", "Fix the retry", "retry-notes.txt"),
				content: [
					{ type: "text", text: "Fix the retry" },
					...["retry-notes.txt", "backoff-plan.md"].map((name, index) => ({
						type: "attachment" as const,
						attachmentId: `q2-file-${index}`,
						name,
						mimeType: "text/plain",
					})),
				],
			},
		]),
	},
	play: async ({ canvasElement }) => {
		expectSoundLayout(drawer(canvasElement));
		expectNoSqueezedText(drawer(canvasElement), READABLE_PROMPT_PX);
		await expectEveryRowsActions(canvasElement, "icon", "folded");
		const files = (count: number) =>
			i18n._(
				msg({ message: plural(count, { one: "# file", other: "# files" }) }),
			);
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("option", {
				name: "Passe den Abstand an",
				description: files(1),
			}),
		).toBeInTheDocument();
		await expect(
			canvas.getByRole("option", {
				name: "Fix the retry",
				description: files(2),
			}),
		).toBeInTheDocument();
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

export const PausedByRecovery: Story = {
	args: { queue: queueOf(PROMPTS, { paused: true, pausedByRecovery: true }) },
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

export const ManyPausedPrompts: Story = {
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

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: {
		queue: queueOf([prompt("q1", LONG_PROMPT), prompt("q2", UNBROKEN_PROMPT)], {
			paused: true,
			pausedByShutdown: true,
		}),
	},
	play: async ({ canvasElement }) => {
		expectSoundLayout(drawer(canvasElement));
		expectNoSqueezedText(drawer(canvasElement), READABLE_PROMPT_PX);
		await expectEveryRowsActions(canvasElement, "icon");
	},
};

export const NarrowGerman: Story = { ...Narrow, globals: { locale: "de" } };

export const Narrow240: Story = {
	parameters: { paneWidth: 240 },
	args: {
		queue: queueOf(PROMPTS, { paused: true }),
	},
	play: async ({ canvasElement }) => {
		expectSoundLayout(drawer(canvasElement));
		await rowsShareLeftEdge(canvasElement);
		await expectEveryRowsActions(canvasElement, "icon", "folded");
	},
};

export const Narrow240German: Story = {
	...Narrow240,
	globals: { locale: "de" },
};

export const Wide: Story = {
	parameters: {
		paneWidth: 1200,
		layoutChecks: {
			wide: "The pane is as wide as the canvas, plus the frame padding",
		},
	},
	args: LongPrompts.args,
	play: async ({ canvasElement }) => expectSoundLayout(drawer(canvasElement)),
};

const SHORT_PANE_PX = 240;

export const ShortPanePaused: Story = {
	parameters: { paneWidth: 320 },
	args: { queue: queueOf(PROMPTS, { paused: true }) },
	render: function ShortPane(args) {
		const paneRef = useRef<HTMLDivElement>(null);
		return (
			<div
				className="flex flex-col justify-end"
				ref={paneRef}
				style={{ height: SHORT_PANE_PX }}
			>
				<WorkDrawer {...args} paneRef={paneRef} />
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const scroller = drawer(canvasElement).querySelector(
			"[data-work-drawer-scroller]",
		);
		if (!scroller) throw new Error("scroller missing");
		const box = scroller.getBoundingClientRect();
		await waitFor(() => expect(box.height).toBeGreaterThan(0));
		for (const row of within(canvasElement).getAllByRole("option")) {
			row.scrollIntoView({ block: "nearest" });
			const rect = row.getBoundingClientRect();
			const view = scroller.getBoundingClientRect();
			await expect(rect.top).toBeGreaterThanOrEqual(view.top - 1);
			await expect(rect.bottom).toBeLessThanOrEqual(view.bottom + 1);
		}
	},
};

const liveQueue = (
	initial: UserMessage[],
	overrides: Parameters<typeof queueOf>[1] = {},
) =>
	function LiveQueue(args: Parameters<typeof WorkDrawer>[0]) {
		const [prompts, setPrompts] = useState(initial);
		const queue = queueOf(prompts, {
			...overrides,
			remove: async (id) =>
				setPrompts((current) => current.filter((entry) => entry.id !== id)),
			update: async (id, content) =>
				setPrompts((current) =>
					current.map((entry) =>
						entry.id === id ? { ...entry, content } : entry,
					),
				),
		});
		return <WorkDrawer {...args} queue={queue} />;
	};

const removeWithKeyboard = async (row: HTMLElement) => {
	row.focus();
	await userEvent.tab();
	await userEvent.tab();
	await expect(
		within(row).getByRole("button", {
			name: i18n._(msg({ message: "Remove queued message" })),
		}),
	).toHaveFocus();
	await userEvent.keyboard("{Enter}");
};

export const RemoveByClickFocusesNextRow: Story = {
	render: liveQueue(PROMPTS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByRole("option", { name: "Then run the linter" });
		await userEvent.click(
			within(row).getByRole("button", {
				name: i18n._(msg({ message: "Remove queued message" })),
			}),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("option", { name: "Explain what you changed" }),
			).toHaveFocus(),
		);
	},
};

export const RemoveLastFocusesPreviousRow: Story = {
	render: liveQueue(PROMPTS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await removeWithKeyboard(
			canvas.getByRole("option", { name: "Explain what you changed" }),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("option", { name: "Then run the linter" }),
			).toHaveFocus(),
		);
	},
};

export const RemoveFromMenuWhenNarrow: Story = {
	parameters: { paneWidth: 260 },
	render: liveQueue(PROMPTS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByRole("option", { name: "Then run the linter" });
		row.focus();
		await userEvent.tab();
		await userEvent.tab();
		await expect(
			within(row).getByRole("button", {
				name: i18n._(msg({ message: "More actions" })),
			}),
		).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		const remove = await within(document.body).findByRole("menuitem", {
			name: i18n._(msg({ message: "Remove" })),
		});
		await waitFor(() => expect(remove).toBeVisible());
		await userEvent.click(remove);
		await waitFor(() =>
			expect(
				canvas.getByRole("option", { name: "Explain what you changed" }),
			).toHaveFocus(),
		);
		await expect(canvas.getAllByRole("option")).toHaveLength(2);
	},
};

export const RemoveOnlyRowReturnsToComposer: Story = {
	render: liveQueue(PROMPTS.slice(0, 1)),
	play: async ({ args, canvasElement }) => {
		await removeWithKeyboard(within(canvasElement).getByRole("option"));
		await waitFor(() => expect(args.onExit).toHaveBeenCalledWith("composer"));
	},
};

export const ClearAllByClickReturnsToComposer: Story = {
	render: liveQueue(PROMPTS, { paused: true }),
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Clear all" })),
			}),
		);
		await waitFor(() => expect(args.onExit).toHaveBeenCalledWith("composer"));
	},
};

export const SavedEditFocusesRow: Story = {
	render: liveQueue(PROMPTS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByRole("option", { name: "Then run the linter" });
		row.focus();
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.keyboard("{Enter}");
		const edit = await within(document.body).findByRole("menuitem", {
			name: i18n._(msg({ message: "Edit" })),
		});
		await waitFor(() => expect(edit).toHaveFocus());
		await expect(within(document.body).getAllByRole("menuitem")).toHaveLength(
			1,
		);
		await userEvent.keyboard("{Enter}");
		const editor = await canvas.findByRole("textbox", {
			name: i18n._(msg({ message: "Edit queued message" })),
		});
		await waitFor(() => expect(editor).toHaveFocus());
		await userEvent.keyboard(" again{Enter}");
		await waitFor(() =>
			expect(
				canvas.getByRole("option", { name: "Then run the linter again" }),
			).toHaveFocus(),
		);
	},
};

export const PreviewFitsNarrowPane: Story = {
	parameters: { paneWidth: 260 },
	args: { queue: queueOf([prompt("q1", LONG_PROMPT), ...PROMPTS.slice(1)]) },
	play: async ({ args, canvasElement }) => {
		const text = drawer(canvasElement).querySelector("[data-prompt-text]");
		if (!text) throw new Error("prompt text missing");
		await userEvent.click(text);
		const preview = await waitFor(() => {
			const found = document.querySelector("[data-prompt-preview]");
			if (!found) throw new Error("preview missing");
			expect(found).toBeVisible();
			return found;
		});
		const pane = canvasElement.querySelector("[data-pane]");
		if (!pane) throw new Error("pane missing");
		const box = pane.getBoundingClientRect();
		const rect = preview.getBoundingClientRect();
		await expect(rect.left).toBeGreaterThanOrEqual(box.left);
		await expect(rect.right).toBeLessThanOrEqual(box.right);
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(document.querySelector("[data-prompt-preview]")).toBeNull(),
		);
		await expect(args.onExit).not.toHaveBeenCalled();
	},
};

export const EditWithKeyAppends: Story = {
	render: liveQueue(PROMPTS),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		canvas.getByRole("option", { name: "Then run the linter" }).focus();
		await userEvent.keyboard("e");
		const editor = await canvas.findByRole("textbox", {
			name: i18n._(msg({ message: "Edit queued message" })),
		});
		await waitFor(() => expect(editor).toHaveFocus());
		await userEvent.keyboard(" now{Enter}");
		await waitFor(() =>
			expect(
				canvas.getByRole("option", { name: "Then run the linter now" }),
			).toHaveFocus(),
		);
	},
};
