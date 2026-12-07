import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import type {
	ComposerMentionEntry,
	ComposerMentionProvider,
} from "../PromptInput/types";
import { DictationError } from "../PromptInput/utils/dictationError";
import { MessageComposer } from "./MessageComposer";
import type { MessageEmojiSuggestion } from "./types";

function Initial({ name, color }: { name: string; color: string }) {
	return (
		<span
			className="flex size-5 items-center justify-center rounded-full font-medium text-[10px] text-white"
			style={{ backgroundColor: color }}
		>
			{name[0]}
		</span>
	);
}

function mention(
	id: string,
	label: string,
	description: string,
	color: string,
): ComposerMentionEntry {
	return {
		id,
		label,
		description,
		icon: <Initial color={color} name={label} />,
		select: (ctx) =>
			ctx.insertChip({
				label: `@${label}`,
				serialized: `@${id}`,
				brandColor: color,
			}),
	};
}

const PEOPLE = [
	mention("avi", "Avi Peltz", "Engineering", "#2563EB"),
	mention("satya", "Satya Patel", "Engineering", "#16A34A"),
	mention("harshith", "Harshith Kumar", "Design", "#DB2777"),
];

const AGENTS = [
	mention("claude", "Claude", "Coding agent", "#D97706"),
	mention("codex", "Codex", "Coding agent", "#0F766E"),
];

const MENTION_PROVIDERS: ComposerMentionProvider[] = [
	{
		id: "people",
		title: "People",
		priority: 0,
		source: { kind: "static", load: () => PEOPLE },
	},
	{
		id: "agents",
		title: "Agents",
		priority: 1,
		source: { kind: "static", load: () => AGENTS },
	},
];

const EMOJI: MessageEmojiSuggestion[] = [
	{ name: "rocket", emoji: "🚀" },
	{ name: "rotating_light", emoji: "🚨" },
	{ name: "robot_face", emoji: "🤖" },
	{ name: "white_check_mark", emoji: "✅" },
	{ name: "tada", emoji: "🎉" },
	{ name: "eyes", emoji: "👀" },
];

const emojiSuggestions = (query: string) =>
	EMOJI.filter((suggestion) => suggestion.name.includes(query.toLowerCase()));

const SENT_MESSAGE = `**Deploy plan** for the relay fix:

1. Merge \`#10561\` after CI is green
2. Watch the reconnect rate for *ten minutes*

> Rollback is one click in the deploy dashboard.

Runbook: [deploy workflows](https://docs.paradev.com/deploy-workflows)`;

const SCREENSHOT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0ea5e9"/><circle cx="32" cy="32" r="18" fill="#f59e0b"/></svg>`;

const meta = {
	title: "Chat/MessageComposer",
	component: MessageComposer,
	args: {
		placeholder: "Message #eng-desktop",
		mentionProviders: MENTION_PROVIDERS,
		onSubmit: fn(),
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-[34rem] items-end bg-background p-8 text-sm text-foreground">
				<div className="mx-auto w-full max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof MessageComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

async function typeInEditor(canvasElement: HTMLElement, text: string) {
	const editor = within(canvasElement).getByRole("textbox");
	await userEvent.click(editor);
	await userEvent.keyboard(text);
	return editor;
}

function stubMicrophone() {
	const context = new AudioContext();
	const oscillator = context.createOscillator();
	const destination = context.createMediaStreamDestination();
	oscillator.frequency.value = 220;
	oscillator.connect(destination);
	oscillator.start();
	spyOn(navigator.mediaDevices, "getUserMedia").mockResolvedValue(
		destination.stream,
	);
	return () => {
		void context.close();
	};
}

export const Empty: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Message #eng-desktop")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Send message" }),
		).toBeDisabled();
		await expect(canvas.queryByRole("button", { name: "Dictate" })).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: "Attach files" }),
		).toBeNull();
	},
};

export const AllControls: Story = {
	args: {
		allowAttachments: true,
		dictation: { transcribe: fn(async () => "Ship it after the canary.") },
		getEmojiSuggestions: emojiSuggestions,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Attach files" }),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Dictate" })).toBeVisible();
	},
};

export const Typed: Story = {
	play: async ({ canvasElement }) => {
		await typeInEditor(
			canvasElement,
			"Canary is green on macOS and Windows. Cutting the release branch now.",
		);
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", { name: "Send message" }),
			).toBeEnabled(),
		);
	},
};

export const SentOnEnter: Story = {
	play: async ({ args, canvasElement }) => {
		const editor = await typeInEditor(canvasElement, "Merging #10561 now");
		await waitFor(() => expect(editor).toHaveTextContent("Merging #10561 now"));
		await userEvent.keyboard("{Enter}");
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith({
				text: "Merging #10561 now",
				mentions: [],
				files: [],
			}),
		);
		await waitFor(() => expect(editor).toHaveTextContent(""));
	},
};

export const SubmitRefusedKeepsDraft: Story = {
	args: { onSubmit: fn(() => false) },
	play: async ({ args, canvasElement }) => {
		const editor = await typeInEditor(canvasElement, "You are offline");
		await waitFor(() => expect(editor).toHaveTextContent("You are offline"));
		await userEvent.keyboard("{Enter}");
		await waitFor(() => expect(args.onSubmit).toHaveBeenCalledTimes(1));
		await expect(editor).toHaveTextContent("You are offline");
	},
};

export const FormattingActive: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("textbox"));
		await userEvent.click(
			canvas.getByRole("button", { name: "Bulleted list" }),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Bold" }));
		await userEvent.keyboard("Blocked on the notarization step");
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Bold" })).toHaveAttribute(
				"aria-pressed",
				"true",
			),
		);
		await expect(
			canvas.getByRole("button", { name: "Bulleted list" }),
		).toHaveAttribute("aria-pressed", "true");
		await expect(canvas.getByRole("listitem")).toHaveTextContent(
			"Blocked on the notarization step",
		);
	},
};

export const LinkPopover: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("textbox"));
		await userEvent.click(canvas.getByRole("button", { name: "Link" }));
		const input = await within(document.body).findByPlaceholderText(
			"Paste a link",
		);
		await waitFor(() => expect(input).toBeVisible());
		await waitFor(() => expect(input).toHaveFocus());
	},
};

export const MentionMenu: Story = {
	play: async ({ canvasElement }) => {
		const editor = await typeInEditor(canvasElement, "Can you review this, @");
		const menu = await within(canvasElement).findByRole("listbox");
		await expect(within(menu).getByText("People")).toBeVisible();
		await expect(within(menu).getByText("Codex")).toBeVisible();
		const [first, second] = within(menu).getAllByRole("option");
		await waitFor(() => expect(first).toHaveAttribute("aria-selected", "true"));
		await userEvent.keyboard("{ArrowDown}");
		await waitFor(() =>
			expect(second).toHaveAttribute("aria-selected", "true"),
		);
		await expect(editor).toHaveAttribute("aria-activedescendant", second?.id);
	},
};

export const MentionFiltered: Story = {
	play: async ({ canvasElement }) => {
		await typeInEditor(canvasElement, "@sat");
		const menu = await within(canvasElement).findByRole("listbox");
		await waitFor(() =>
			expect(within(menu).queryByText("Avi Peltz")).toBeNull(),
		);
		await expect(within(menu).getByText("Satya Patel")).toBeVisible();
	},
};

export const MentionPicked: Story = {
	play: async ({ args, canvasElement }) => {
		const editor = await typeInEditor(canvasElement, "@sat");
		const menu = await within(canvasElement).findByRole("listbox");
		await waitFor(() =>
			expect(within(menu).queryByText("Avi Peltz")).toBeNull(),
		);
		await userEvent.keyboard("{Enter}");
		await waitFor(() => expect(editor).toHaveTextContent("@Satya Patel"));
		await expect(args.onSubmit).not.toHaveBeenCalled();
		await expect(editor.querySelector("[data-mention-chip]")).toHaveTextContent(
			"@Satya Patel",
		);
	},
};

const FAILING_SEARCH: ComposerMentionProvider = {
	id: "issues",
	title: "Issues",
	priority: 2,
	source: {
		kind: "search",
		emptyState: "No matching issues",
		search: () => Promise.reject(new Error("gh is not signed in")),
	},
};

export const MentionSearchFailed: Story = {
	args: { mentionProviders: [...MENTION_PROVIDERS, FAILING_SEARCH] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await typeInEditor(canvasElement, "@");
		const status = await canvas.findByRole("status");
		await waitFor(() =>
			expect(status).toHaveTextContent("Issues: search failed"),
		);
		const announced: string[] = [];
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				for (const node of record.addedNodes) {
					announced.push(node.textContent ?? "");
				}
			}
		});
		observer.observe(status, {
			childList: true,
			subtree: true,
			characterData: true,
		});
		await userEvent.keyboard("av");
		await waitFor(() =>
			expect(canvas.getByRole("option", { name: /Avi Peltz/ })).toBeVisible(),
		);
		await waitFor(() =>
			expect(
				within(canvas.getByRole("listbox")).queryByText("Search failed"),
			).not.toBeInTheDocument(),
		);
		observer.disconnect();
		await expect(announced).toEqual([]);
		await userEvent.keyboard("zz");
		await waitFor(() =>
			expect(canvas.queryByRole("listbox")).not.toBeInTheDocument(),
		);
	},
};

const FAILS_ON_QUERY: ComposerMentionProvider = {
	...FAILING_SEARCH,
	source: {
		kind: "search",
		emptyState: "No matching issues",
		search: (query) =>
			query === ""
				? Promise.resolve([])
				: Promise.reject(new Error("gh is not signed in")),
	},
};

export const MentionSearchFailsForQuery: Story = {
	args: { mentionProviders: [...MENTION_PROVIDERS, FAILS_ON_QUERY] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await typeInEditor(canvasElement, "@");
		await expect(await canvas.findByText("No matching issues")).toBeVisible();
		await userEvent.keyboard("av");
		await waitFor(() =>
			expect(canvas.getByRole("option", { name: /Avi Peltz/ })).toBeVisible(),
		);
		await waitFor(() =>
			expect(canvas.getByRole("status")).toHaveTextContent(
				"Issues: search failed",
			),
		);
		await expect(
			within(canvas.getByRole("listbox")).queryByText("Search failed"),
		).not.toBeInTheDocument();
	},
};

export const MentionSearchFailureClosesMenu: Story = {
	args: { mentionProviders: [...MENTION_PROVIDERS, FAILS_ON_QUERY] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await typeInEditor(canvasElement, "@");
		await expect(await canvas.findByText("No matching issues")).toBeVisible();
		const status = canvas.getByRole("status");
		await expect(status).toHaveTextContent("");
		const added: string[] = [];
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				for (const node of record.addedNodes) {
					added.push(node.textContent ?? "");
				}
			}
		});
		observer.observe(status, { childList: true, subtree: true });
		await userEvent.keyboard("zz");
		await waitFor(() =>
			expect(canvas.queryByRole("listbox")).not.toBeInTheDocument(),
		);
		await waitFor(() =>
			expect(canvas.getByRole("status")).toHaveTextContent(
				"Issues: search failed",
			),
		);
		observer.disconnect();
		await expect(canvas.getByRole("status")).toBe(status);
		await expect(added.join("")).toContain("Issues: search failed");
	},
};

export const MentionSearchFailsWhileTyping: Story = {
	args: { mentionProviders: [...MENTION_PROVIDERS, FAILING_SEARCH] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await typeInEditor(canvasElement, "@av");
		await waitFor(() =>
			expect(canvas.getByRole("option", { name: /Avi Peltz/ })).toBeVisible(),
		);
		await waitFor(() =>
			expect(canvas.getByRole("status")).toHaveTextContent(
				"Issues: search failed",
			),
		);
		await userEvent.keyboard("zz");
		await waitFor(() =>
			expect(canvas.queryByRole("listbox")).not.toBeInTheDocument(),
		);
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Issues: search failed",
		);
	},
};

export const BrowseMenu: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Add files, apps, and more" }),
		);
		const menu = await canvas.findByRole("listbox");
		await expect(within(menu).getByText("Agents")).toBeVisible();
		await expect(within(menu).getByText("Claude")).toBeVisible();
	},
};

export const EmojiSuggestions: Story = {
	args: { getEmojiSuggestions: emojiSuggestions },
	play: async ({ canvasElement }) => {
		await typeInEditor(canvasElement, "Shipped :ro");
		const menu = await within(canvasElement).findByRole("listbox");
		await expect(within(menu).getAllByRole("option")).toHaveLength(3);
		await expect(within(menu).getByText(":rocket:")).toBeVisible();
	},
};

export const EmojiShortcodeReplaced: Story = {
	args: { getEmojiSuggestions: emojiSuggestions },
	play: async ({ canvasElement }) => {
		const editor = await typeInEditor(canvasElement, "Release is out :tada:");
		await waitFor(() => expect(editor).toHaveTextContent("Release is out 🎉"));
	},
};

export const WithAttachments: Story = {
	args: { allowAttachments: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const input =
			canvasElement.querySelector<HTMLInputElement>('input[type="file"]');
		if (!input) throw new Error("The composer has no file input");
		await userEvent.upload(input, [
			new File([SCREENSHOT_SVG], "sidebar-regression.svg", {
				type: "image/svg+xml",
			}),
			new File(["{}"], "bun.lock", { type: "" }),
			new File(["relay closed 1006\n"], "relay.log", { type: "text/plain" }),
		]);
		await expect(
			await canvas.findByRole("img", { name: "sidebar-regression.svg" }),
		).toBeVisible();
		await expect(canvas.getByTitle("bun.lock")).toBeVisible();
		await expect(canvas.getByTitle("relay.log")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Send message" }),
		).toBeEnabled();
	},
};

export const DraggingFilesOver: Story = {
	args: { allowAttachments: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const transfer = new DataTransfer();
		transfer.items.add(
			new File(["relay closed 1006\n"], "relay.log", { type: "text/plain" }),
		);
		canvas.getByRole("textbox").dispatchEvent(
			new DragEvent("dragover", {
				bubbles: true,
				cancelable: true,
				dataTransfer: transfer,
			}),
		);
		await waitFor(() =>
			expect(canvas.getByText("Drop to attach").parentElement).toHaveAttribute(
				"aria-hidden",
				"false",
			),
		);
	},
};

export const EditingSentMessage: Story = {
	args: {
		initialMarkdown: SENT_MESSAGE,
		onCancel: fn(),
		autoFocus: true,
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = canvas.getByRole("textbox");
		await expect(within(editor).getByText("Deploy plan").tagName).toBe(
			"STRONG",
		);
		await expect(
			within(editor).getByRole("link", { name: "deploy workflows" }),
		).toBeVisible();
		const save = canvas.getByRole("button", { name: "Save" });
		await waitFor(() => expect(save).toBeEnabled());
		await expect(
			canvas.queryByRole("button", { name: "Send message" }),
		).toBeNull();
		await waitFor(() => expect(editor).toHaveFocus());
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(args.onCancel).toHaveBeenCalledTimes(1));
	},
};

export const EditedAndSaved: Story = {
	args: { initialMarkdown: "Merging now", onCancel: fn(), autoFocus: true },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = canvas.getByRole("textbox");
		await waitFor(() => expect(editor).toHaveFocus());
		await userEvent.keyboard(", canary first");
		const save = canvas.getByRole("button", { name: "Save" });
		await waitFor(() => expect(save).toBeEnabled());
		await userEvent.click(save);
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith({
				text: "Merging now, canary first",
				mentions: [],
				files: [],
			}),
		);
	},
};

export const Recording: Story = {
	args: { dictation: { transcribe: fn(async () => "") } },
	beforeEach: stubMicrophone,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Dictate" }));
		await expect(
			await canvas.findByRole("button", { name: "Stop dictation" }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: "Send message" }),
		).toBeDisabled();
	},
};

export const DictationFailed: Story = {
	args: {
		dictation: {
			transcribe: fn(async () => {
				throw new DictationError("Transcription service is unavailable", {
					canRetry: true,
				});
			}),
			onError: fn(),
		},
	},
	beforeEach: stubMicrophone,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Dictate" }));
		await userEvent.click(
			await canvas.findByRole("button", { name: "Stop dictation" }),
		);
		await expect(
			await canvas.findByText("Transcription service is unavailable"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Retry dictation" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Discard recording" }),
		).toBeVisible();
	},
};
