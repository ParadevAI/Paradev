import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import { SessionModeProvider } from "../../providers/SessionModeProvider";
import { ApprovalRow } from "./ApprovalRow";
import {
	ACP_OPTIONS,
	approval,
	editCall,
	LONG_COMMAND,
	LONG_TITLE,
	RISKY_COMMAND,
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
		target: shellCall("bun run test --filter=@superset/desktop"),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const copy = canvas.getByRole("button", {
			name: i18n._(msg({ message: "Copy command" })),
		});
		await expectReachableByTab(copy, 3);
		await userEvent.tab();
		await expect(
			canvas.getByRole("button", { name: i18n._(msg({ message: "Deny" })) }),
		).toHaveFocus();
	},
};

export const RiskyCommand: Story = {
	tags: ["screenshot"],
	parameters: { paneWidth: 320 },
	decorators: [
		(Story) => (
			<SessionModeProvider value="full-access">
				<Story />
			</SessionModeProvider>
		),
	],
	args: {
		item: approval({
			title: RISKY_COMMAND,
			reason:
				"Dangerous rm operation on possibly-empty variable path: $W/$d/node_modules in `rm -rf $W/$d/node_modules` (rewrite it as a literal path)",
			options: [
				{ optionId: "yes", kind: "allow_once", label: "Yes" },
				{ optionId: "no", kind: "reject_once", label: "No" },
			],
		}),
		target: shellCall(RISKY_COMMAND),
	},
};

export const ReviewRiskyCommand: Story = {
	args: RiskyCommand.args,
	parameters: RiskyCommand.parameters,
	decorators: RiskyCommand.decorators,
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const expand = canvas.getByRole("button", {
			name: i18n._(msg({ message: "Full command" })),
		});
		await expect(expand).toHaveAttribute("aria-expanded", "false");
		await expect(
			canvas.getByText("… rm -rf $W/$d/node_modules …"),
		).toBeVisible();
		expectSoundLayout(card(canvasElement), canvas.getByTestId("pane"));
		await userEvent.click(
			canvas.getByRole("button", {
				name: i18n._(msg({ message: "Copy command" })),
			}),
		);
		await expect(write).toHaveBeenCalledWith(args.item.title);
		await expect(args.onRespond).not.toHaveBeenCalled();
		await userEvent.click(expand);
		await expect(canvas.getByText(/Dangerous rm operation/)).toBeVisible();
		const deletion = canvas.getByText("rm -rf $W/$d/node_modules");
		await expect(deletion.closest("pre")?.textContent).toBe(args.item.title);
		const viewport = deletion.closest<HTMLElement>("[tabindex]");
		if (!viewport) throw new Error("Missing command scroller");
		await waitFor(() => {
			const rect = deletion.getBoundingClientRect();
			const bounds = viewport.getBoundingClientRect();
			expect(rect.top).toBeGreaterThanOrEqual(bounds.top);
			expect(rect.bottom).toBeLessThanOrEqual(bounds.bottom);
		});
		await userEvent.click(expand);
		await userEvent.click(
			canvas.getByRole("button", {
				name: i18n._(msg({ message: "Run once" })),
			}),
		);
		await expect(args.onRespond).toHaveBeenCalledWith("approval-1", {
			type: "option",
			optionId: "yes",
		});
	},
};

export const CommandWithExplanation: Story = {
	args: {
		item: approval({ title: "Push the requested branch?" }),
		target: shellCall("git push origin HEAD"),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		await userEvent.click(
			canvas.getByRole("button", {
				name: i18n._(msg({ message: "Copy command" })),
			}),
		);
		await expect(write).toHaveBeenCalledWith("git push origin HEAD");
		await expect(canvas.getByText("Push the requested branch?")).toBeVisible();
	},
};

export const LongCommandTitle: Story = {
	parameters: { paneWidth: 320 },
	args: {
		item: approval({ title: LONG_COMMAND.replaceAll(" && ", " | ") }),
		target: shellCall(LONG_COMMAND),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = canvas.getByText(LONG_COMMAND.replaceAll(" && ", " | "));
		const viewport = title.closest<HTMLElement>("[tabindex]");
		if (!viewport) throw new Error("Missing title scroller");
		await waitFor(() => expect(viewport.tabIndex).toBe(0));
		await expect(viewport.clientHeight).toBeLessThan(viewport.scrollHeight);
		await expectReachableByTab(viewport, 4);
		await userEvent.tab();
		await expect(
			canvas.getByRole("button", {
				name: i18n._(msg({ message: "Full command" })),
			}),
		).toHaveFocus();
	},
};

export const MissingCommand: Story = {
	args: {
		item: approval({ title: "echo before\ngit push" }),
		target: shellCall(""),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("echo before git push").innerText,
		).toBe("echo before\ngit push");
		await expect(
			within(canvasElement).queryByRole("button", {
				name: i18n._(msg({ message: "Copy command" })),
			}),
		).toBeNull();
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
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const note = "This changes the database schema.";
		await expect(canvas.queryByText(note)).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: i18n._(msg({ message: "Details" })) }),
		);
		await expect(await canvas.findByText(note)).toBeVisible();
	},
};

export const PendingEditShowsTheDiff: Story = {
	args: {
		item: approval({ title: "Write slugify.ts", options: ACP_OPTIONS }),
		target: editCall(),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvasElement.querySelector("diffs-container")).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: i18n._(msg({ message: "Changes" })) }),
		);
		await waitFor(() =>
			expect(canvasElement.querySelector("diffs-container")).not.toBeNull(),
		);
		await userEvent.click(
			canvas.getByRole("button", { name: i18n._(msg({ message: "Changes" })) }),
		);
		await expect(canvasElement.querySelector("diffs-container")).toBeNull();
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
		target: shellCall(`cat ${UNBROKEN_PATH}`),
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
	args: {
		item: approval({ title: LONG_COMMAND }),
		target: shellCall(LONG_COMMAND),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const expand = canvas.getByRole("button", {
			name: i18n._(msg({ message: "Full command" })),
		});
		expand.focus();
		await userEvent.keyboard("{Enter}");
		let box: HTMLElement | null = canvas.getByText(LONG_COMMAND);
		while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
		if (!box) throw new Error("The command is not cut");
		const scroller = box;
		await waitFor(() => expect(fadesAtEdge(scroller, "bottom")).toBe(true));
		await expect(expand).toHaveFocus();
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

export const OptionalWithoutComposer: Story = {
	args: {
		item: {
			...approval(),
			form: {
				message: "Which screenshots should I include?",
				nonBlocking: true,
				fields: [{ id: "screens", input: "text" }],
			},
		},
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("button", { name: "Reply" })).toBeNull();
		await userEvent.type(canvas.getByRole("textbox"), "Only the summary");
		await userEvent.click(canvas.getByRole("button", { name: "Submit" }));
		await expect(args.onRespond).toHaveBeenCalledWith(args.item.id, {
			type: "form",
			values: { screens: "Only the summary" },
		});
	},
};
