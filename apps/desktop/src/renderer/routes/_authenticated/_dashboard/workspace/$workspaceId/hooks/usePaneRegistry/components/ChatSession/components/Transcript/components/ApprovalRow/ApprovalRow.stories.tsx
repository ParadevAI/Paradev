import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { SessionModeProvider } from "../../providers/SessionModeProvider";
import { ApprovalRow } from "./ApprovalRow";
import {
	ACP_OPTIONS,
	approval,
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

async function expectShownInTabOrder(
	canvasElement: HTMLElement,
	layout: "row" | "column",
	names: string[],
) {
	const buttons = names.map((name) =>
		within(canvasElement).getByRole("button", { name }),
	);
	const boxes = buttons.map((button) => button.getBoundingClientRect());
	for (const [index, box] of boxes.entries()) {
		const before = boxes[index - 1];
		if (!before) continue;
		if (layout === "row") {
			await expect(box.top).toBe(before.top);
			await expect(box.left).toBeGreaterThan(before.right);
		} else {
			await expect(box.top).toBeGreaterThanOrEqual(before.bottom);
			await expect(box.width).toBe(before.width);
		}
	}
	buttons[0]?.focus();
	for (const button of buttons.slice(1)) {
		await userEvent.tab();
		await expect(document.activeElement).toBe(button);
	}
}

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

/** One row fits, so the buttons stay in one row as at full width. */
export const PendingMidWidth: Story = {
	parameters: { paneWidth: 380 },
	args: { item: approval({ reason: "Outside the workspace." }) },
	play: async ({ canvasElement }) =>
		expectShownInTabOrder(canvasElement, "row", [
			i18n._(msg({ message: "Deny" })),
			i18n._(msg({ message: "Allow for session" })),
			i18n._(msg({ message: "Allow" })),
		]),
};

/** One row does not fit: full-width buttons, Allow first, in Tab order. */
export const NarrowPendingGerman: Story = {
	tags: ["screenshot"],
	globals: { locale: "de" },
	parameters: { paneWidth: 320 },
	args: { item: approval({ reason: "Outside the workspace." }) },
	play: async ({ canvasElement }) => {
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		);
		await expectShownInTabOrder(canvasElement, "column", [
			i18n._(msg({ message: "Allow" })),
			i18n._(msg({ message: "Allow for session" })),
			i18n._(msg({ message: "Deny" })),
		]);
	},
};
