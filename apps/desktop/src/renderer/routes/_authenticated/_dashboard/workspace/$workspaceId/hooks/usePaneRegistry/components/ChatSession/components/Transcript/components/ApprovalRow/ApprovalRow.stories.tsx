import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { SessionModeProvider } from "../../providers/SessionModeProvider";
import { ApprovalRow } from "./ApprovalRow";
import {
	ACP_OPTIONS,
	approval,
	LONG_COMMAND,
	LONG_TITLE,
	shellCall,
	UNBROKEN_PATH,
} from "./fixtures";

const meta = {
	component: ApprovalRow,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }} data-testid="pane">
				<Story />
			</div>
		),
	],
	args: { item: approval(), onRespond: fn() },
} satisfies Meta<typeof ApprovalRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const card = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(".rounded-xl") ??
	canvasElement.querySelector<HTMLElement>("[data-testid=pane]") ??
	canvasElement;

export const Pending: Story = {
	tags: ["screenshot"],
	play: async ({ args, canvasElement }) => {
		const allow = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Allow" })),
		});
		await expectReachableByTab(allow, 6);
		await userEvent.keyboard("{Enter}");
		await expect(args.onRespond).toHaveBeenCalledWith("approval-1", {
			type: "accept",
		});
	},
};

export const PendingCommand: Story = {
	args: {
		item: approval({ title: "bun run test --filter=@superset/desktop" }),
		target: shellCall,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const command = canvas.getByText("bun run test --filter=@superset/desktop");
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
		canvas
			.getAllByRole("button")
			.find(
				(button) =>
					command.compareDocumentPosition(button) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			)
			?.focus();
		await userEvent.tab({ shift: true });
		const scroller = command.closest<HTMLElement>("[tabindex]");
		await expect(scroller?.tabIndex).toBe(-1);
		await expect(scroller).not.toHaveFocus();
	},
};

export const PendingWithReason: Story = {
	args: {
		item: approval({
			reason:
				"The file is outside the workspace and the agent wants to edit it.",
		}),
	},
};

export const PendingFullAccessMode: Story = {
	decorators: [
		(Story) => (
			<SessionModeProvider value="bypassPermissions">
				<Story />
			</SessionModeProvider>
		),
	],
};

export const PendingWithDetail: Story = {
	args: {
		item: approval({
			title: "Run the migration",
			detail: [
				{ type: "text", text: "This changes the database schema." },
				{
					type: "terminal",
					command: "bun run db:migrate",
					output: "Applying 0042_add_sessions.sql",
				},
			],
		}),
	},
};

export const PendingAgentOptions: Story = {
	tags: ["screenshot"],
	args: { item: approval({ options: ACP_OPTIONS }) },
};

export const PendingAsker: Story = {
	args: { asker: "Explore", item: approval() },
};

export const AnsweredAllowed: Story = {
	tags: ["screenshot"],
	args: {
		item: approval({ status: "answered", decision: { type: "accept" } }),
	},
};

export const AnsweredForSession: Story = {
	args: {
		item: approval({
			status: "answered",
			decision: { type: "accept_for_session" },
		}),
	},
};

export const AnsweredDenied: Story = {
	args: {
		item: approval({ status: "answered", decision: { type: "decline" } }),
	},
};

export const AnsweredCanceled: Story = {
	args: {
		item: approval({ status: "answered", decision: { type: "cancel" } }),
	},
};

export const AnsweredOption: Story = {
	args: {
		item: approval({
			status: "answered",
			options: ACP_OPTIONS,
			decision: { type: "option", optionId: "always" },
		}),
	},
};

export const AnsweredWithoutDecision: Story = {
	args: { item: approval({ status: "answered" }) },
};

export const AnsweredAfterTarget: Story = {
	args: {
		afterTarget: true,
		item: approval({ status: "answered", decision: { type: "accept" } }),
	},
};

export const Expired: Story = {
	args: { item: approval({ status: "stale" }) },
};

export const ExpiredAfterTarget: Story = {
	args: { afterTarget: true, item: approval({ status: "stale" }) },
};

export const LinkPending: Story = {
	args: {
		item: approval({
			title: "Sign in to finish connecting the plugin",
			link: { url: "https://example.com/oauth/authorize?client=paradev" },
		}),
	},
};

export const LinkAnswered: Story = {
	args: {
		item: approval({
			title: "Sign in to finish connecting the plugin",
			link: { url: "https://example.com/oauth/authorize" },
			status: "answered",
			decision: { type: "accept" },
		}),
	},
};

export const LongTextPending: Story = {
	args: {
		asker: "A subagent with a very long name that describes all of its work",
		item: approval({ title: LONG_TITLE, reason: LONG_TITLE }),
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

/** An unbroken title wraps inside the card, like the reason below it. */
export const UnbrokenPathPending: Story = {
	args: {
		item: approval({ title: UNBROKEN_PATH, reason: UNBROKEN_PATH }),
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const UnbrokenCommandPending: Story = {
	args: {
		item: approval({ title: `cat ${UNBROKEN_PATH}` }),
		target: shellCall,
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

const fadesAtEdge = (box: HTMLElement, edge: "top" | "bottom") => {
	const edgeOf = (rect: DOMRect) => (edge === "top" ? rect.top : rect.bottom);
	const boxRect = box.getBoundingClientRect();
	return [
		...(box.parentElement?.querySelectorAll<HTMLElement>("[aria-hidden]") ??
			[]),
	].some((fade) => {
		const rect = fade.getBoundingClientRect();
		return (
			rect.height > 0 &&
			rect.width >= boxRect.width - 1 &&
			Math.abs(edgeOf(rect) - edgeOf(boxRect)) <= 1
		);
	});
};

/** A command taller than its box fades at the cut edge, takes focus from the keyboard and scrolls to its end. */
export const LongCommandPending: Story = {
	parameters: { paneWidth: 320 },
	args: { item: approval({ title: LONG_COMMAND }), target: shellCall },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		let box: HTMLElement | null = canvas.getByText(LONG_COMMAND);
		while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
		if (!box) throw new Error("The command is not cut");
		const scroller = box;
		await waitFor(() => expect(fadesAtEdge(scroller, "bottom")).toBe(true));
		canvas
			.getAllByRole("button")
			.find(
				(button) =>
					scroller.compareDocumentPosition(button) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			)
			?.focus();
		await userEvent.tab({ shift: true });
		await expect(scroller).toHaveFocus();
		scroller.scrollTop = scroller.scrollHeight;
		await waitFor(() => {
			expect(fadesAtEdge(scroller, "bottom")).toBe(false);
			expect(fadesAtEdge(scroller, "top")).toBe(true);
		});
	},
};

export const LongTitleAnswered: Story = {
	args: {
		item: approval({
			title: UNBROKEN_PATH,
			status: "answered",
			options: [
				{ optionId: "custom", label: LONG_TITLE, kind: "allow_always" },
			],
			decision: { type: "option", optionId: "custom" },
		}),
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const ManyLongOptions: Story = {
	args: {
		item: approval({
			options: [
				{ optionId: "no", label: "No, and tell the agent what to do instead" },
				{ optionId: "yes", label: "Yes, allow this one time only" },
				{
					optionId: "session",
					label: "Yes, and don't ask again for edits in this session",
				},
				{ optionId: "all", label: `Always allow edits in ${UNBROKEN_PATH}` },
				{ optionId: "plan", label: "Yes, and switch to plan mode first" },
			],
		}),
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const NarrowPending: Story = {
	tags: ["screenshot"],
	parameters: { paneWidth: 320 },
	args: {
		item: approval({ title: LONG_TITLE, reason: "Outside the workspace." }),
	},
	play: async ({ canvasElement }) => {
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		);
		await expectReachableByTab(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Allow" })),
			}),
			6,
		);
	},
};

export const NarrowAgentOptions: Story = {
	tags: ["screenshot"],
	parameters: { paneWidth: 320 },
	args: { asker: "Explore", item: approval({ options: ACP_OPTIONS }) },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const NarrowAnswered: Story = {
	tags: ["screenshot"],
	parameters: { paneWidth: 320 },
	args: {
		item: approval({
			title: LONG_TITLE,
			status: "answered",
			decision: { type: "accept_for_session" },
		}),
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const WidePending: Story = {
	parameters: { paneWidth: 896 },
	args: { item: approval({ options: ACP_OPTIONS, reason: LONG_TITLE }) },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

/** Known bug: in German the button row does not wrap, so Deny is pushed out of the card on the left. */
export const NarrowPendingGerman: Story = {
	tags: ["screenshot"],
	globals: { locale: "de" },
	parameters: { paneWidth: 320 },
	args: { item: approval({ reason: "Outside the workspace." }) },
};
