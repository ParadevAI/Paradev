import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ChatStatus } from "ai";
import { GlobeIcon } from "lucide-react";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	createPromptInputAttachmentsStore,
	PromptInput,
	PromptInputActionAddAttachments,
	PromptInputActionMenu,
	PromptInputActionMenuContent,
	PromptInputActionMenuItem,
	PromptInputActionMenuTrigger,
	PromptInputAttachment,
	type PromptInputAttachmentItem,
	PromptInputAttachments,
	PromptInputBody,
	PromptInputButton,
	PromptInputFooter,
	type PromptInputProps,
	PromptInputProvider,
	PromptInputSelect,
	PromptInputSelectContent,
	PromptInputSelectItem,
	PromptInputSelectTrigger,
	PromptInputSelectValue,
	PromptInputSubmit,
	PromptInputTextarea,
	PromptInputTools,
} from "./prompt-input";

const MODELS = [
	{ value: "claude-opus-4-5", label: "Opus 4.5" },
	{ value: "claude-sonnet-4-5", label: "Sonnet 4.5" },
	{ value: "claude-haiku-4-5", label: "Haiku 4.5" },
];

const SCREENSHOT = `data:image/svg+xml;utf8,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#0f172a"/><rect x="16" y="16" width="48" height="168" rx="6" fill="#1e293b"/><rect x="76" y="16" width="108" height="24" rx="6" fill="#1e293b"/><rect x="76" y="52" width="108" height="132" rx="6" fill="#334155"/><path d="M88 164l24-36 20 18 28-44 16 62z" fill="#38bdf8"/></svg>',
)}`;

const ATTACHMENTS: PromptInputAttachmentItem[] = [
	{
		id: "attachment-1",
		type: "file",
		filename: "tab-drag-profile.png",
		mediaType: "image/svg+xml",
		url: SCREENSHOT,
	},
	{
		id: "attachment-2",
		type: "file",
		filename: "drag-trace.json",
		mediaType: "application/json",
		url: "data:application/json;base64,e30=",
	},
	{
		id: "attachment-3",
		type: "file",
		filename:
			"renderer-heap-snapshot-after-80-tab-workspace-drag-2026-11-30.heapsnapshot",
		mediaType: "application/octet-stream",
		url: "data:application/octet-stream;base64,e30=",
	},
];

const LONG_DRAFT = `When I drag a tab in a workspace with about 80 tabs, the tab lags behind the pointer.

Steps:
1. Open a workspace with 80 tabs.
2. Drag the first tab to the end.

Expected: the tab follows the pointer.
Actual: about 9 frames a second, and the fan starts.

Please profile one drag, tell me where the time goes, and fix it without changing how the order is stored on disk.`;

type ComposerProps = PromptInputProps & {
	status?: ChatStatus;
	submitDisabled?: boolean;
	initialInput?: string;
	attachments?: PromptInputAttachmentItem[];
};

function Composer({
	status,
	submitDisabled,
	initialInput,
	attachments,
	...props
}: ComposerProps) {
	const [model, setModel] = useState("claude-sonnet-4-5");
	const [attachmentsStore] = useState(() => {
		const store = createPromptInputAttachmentsStore();
		store.set(attachments ?? []);
		return store;
	});

	return (
		<PromptInputProvider
			attachmentsStore={attachmentsStore}
			initialInput={initialInput}
		>
			<PromptInput {...props}>
				<PromptInputBody>
					<PromptInputAttachments>
						{(attachment) => <PromptInputAttachment data={attachment} />}
					</PromptInputAttachments>
					<PromptInputTextarea placeholder="Ask the agent to change, explain or test something" />
				</PromptInputBody>
				<PromptInputFooter>
					<PromptInputTools>
						<PromptInputActionMenu>
							<PromptInputActionMenuTrigger />
							<PromptInputActionMenuContent>
								<PromptInputActionAddAttachments />
								<PromptInputActionMenuItem>
									<GlobeIcon className="mr-2 size-4" /> Add a web page
								</PromptInputActionMenuItem>
							</PromptInputActionMenuContent>
						</PromptInputActionMenu>
						<PromptInputButton>
							<GlobeIcon className="size-4" />
							<span>Search</span>
						</PromptInputButton>
						<PromptInputSelect onValueChange={setModel} value={model}>
							<PromptInputSelectTrigger aria-label="Model">
								<PromptInputSelectValue />
							</PromptInputSelectTrigger>
							<PromptInputSelectContent>
								{MODELS.map((item) => (
									<PromptInputSelectItem key={item.value} value={item.value}>
										{item.label}
									</PromptInputSelectItem>
								))}
							</PromptInputSelectContent>
						</PromptInputSelect>
					</PromptInputTools>
					<PromptInputSubmit disabled={submitDisabled} status={status} />
				</PromptInputFooter>
			</PromptInput>
		</PromptInputProvider>
	);
}

const meta = {
	title: "AI Elements/PromptInput",
	component: Composer,
	args: { onSubmit: fn(), onError: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const LongDraft: Story = {
	args: { initialInput: LONG_DRAFT },
};

export const WithAttachments: Story = {
	args: {
		initialInput: "Here is the profile and the trace of one slow drag.",
		attachments: ATTACHMENTS,
	},
};

export const RemoveAttachmentWithKeyboard: Story = {
	args: WithAttachments.args,
	play: async ({ canvasElement }) => {
		const [remove] = within(canvasElement).getAllByRole("button", {
			name: "Remove attachment",
		});
		if (!remove) throw new Error("No attachment to remove");
		for (let step = 0; step < 10 && document.activeElement !== remove; step++) {
			await userEvent.tab();
		}
		await expect(remove).toHaveFocus();
		await waitFor(() => expect(getComputedStyle(remove).opacity).toBe("1"));
	},
};

export const Submitted: Story = {
	args: { status: "submitted" },
};

export const Streaming: Story = {
	args: { status: "streaming" },
};

export const Failed: Story = {
	args: { status: "error" },
};

export const SubmitDisabled: Story = {
	args: { submitDisabled: true },
};

export const ActionMenuOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "More actions" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
	},
};

export const SubmitsOnEnter: Story = {
	play: async ({ args, canvasElement }) => {
		const textarea = within(canvasElement).getByRole("textbox");
		await userEvent.type(textarea, "Run the drag-and-drop tests{Enter}");
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith(
				{ text: "Run the drag-and-drop tests", files: [] },
				expect.anything(),
			),
		);
		await expect(textarea).toHaveValue("");
	},
};
