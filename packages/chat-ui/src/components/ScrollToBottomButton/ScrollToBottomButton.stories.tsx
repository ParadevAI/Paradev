import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { MessageScroller } from "../MessageScroller";
import { ScrollToBottomButton } from "./ScrollToBottomButton";

const EXCHANGES: Array<[string, string]> = [
	[
		"Why does the terminal pane freeze when I paste a large diff?",
		"The adopted PTY writes synchronously. A paste larger than the kernel buffer blocks the host-service event loop until the shell drains it.",
	],
	[
		"Can we chunk the write?",
		"Yes. I split the paste into 4 KB chunks and await drain between them in packages/host-service/src/terminals/write.ts.",
	],
	[
		"Does that keep bracketed paste intact?",
		"The start and end markers stay in the first and last chunk, so the shell still treats it as one paste.",
	],
	[
		"Add a regression test.",
		"Added write.node-test.ts: it pastes 1 MB into a real PTY and asserts the loop stays responsive. It runs in 180 ms.",
	],
	["Run the suite.", "All 412 tests pass. Typecheck and lint are clean."],
	[
		"Open the PR.",
		"Opened #10561 with the repro steps, the fix and the test in the description.",
	],
];

const MESSAGES = EXCHANGES.flatMap(([user, assistant], index) => [
	{ id: `user-${index}`, role: "user" as const, text: user },
	{ id: `assistant-${index}`, role: "assistant" as const, text: assistant },
]);

type Position = "start" | "end";

function Transcript({
	className,
	messages = MESSAGES,
	position,
}: {
	position: Position;
	messages?: typeof MESSAGES;
	className?: string;
}) {
	return (
		<MessageScroller.Provider defaultScrollPosition={position}>
			<MessageScroller.Root className="relative mx-auto flex h-80 max-w-2xl flex-col overflow-hidden rounded-xl border border-border">
				<MessageScroller.Viewport className="flex flex-1 flex-col overflow-y-auto">
					<MessageScroller.Content className="flex flex-col gap-5 p-6">
						{messages.map((message) => (
							<MessageScroller.Item
								className={
									message.role === "user"
										? "ml-auto max-w-[80%] rounded-2xl bg-secondary px-4 py-2.5 text-secondary-foreground"
										: "text-foreground/90 leading-relaxed"
								}
								key={message.id}
								messageId={message.id}
							>
								{message.text}
							</MessageScroller.Item>
						))}
					</MessageScroller.Content>
				</MessageScroller.Viewport>
				<div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
					<ScrollToBottomButton className={className} />
				</div>
			</MessageScroller.Root>
		</MessageScroller.Provider>
	);
}

const meta = {
	title: "Chat/ScrollToBottomButton",
	component: ScrollToBottomButton,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ScrollToBottomButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const findButton = (canvasElement: HTMLElement) =>
	within(canvasElement).findByLabelText("Scroll to bottom");

export const ScrolledUp: Story = {
	render: (args) => <Transcript {...args} position="start" />,
	play: async ({ canvasElement }) => {
		const button = await findButton(canvasElement);
		await waitFor(() => expect(button).toHaveAttribute("data-active", "true"));
	},
};

export const HiddenAtBottom: Story = {
	render: (args) => <Transcript {...args} position="end" />,
	play: async ({ canvasElement }) => {
		const button = await findButton(canvasElement);
		await waitFor(() => expect(button).toHaveAttribute("data-active", "false"));
	},
};

export const HiddenWhenTranscriptFits: Story = {
	render: (args) => (
		<Transcript {...args} messages={MESSAGES.slice(0, 2)} position="start" />
	),
	play: async ({ canvasElement }) => {
		const button = await findButton(canvasElement);
		await waitFor(() => expect(button).toHaveAttribute("data-active", "false"));
	},
};

export const ScrollsToBottomOnClick: Story = {
	render: (args) => <Transcript {...args} position="start" />,
	play: async ({ canvasElement }) => {
		const button = await findButton(canvasElement);
		await waitFor(() => expect(button).toHaveAttribute("data-active", "true"));
		await userEvent.click(button);
		await waitFor(() => expect(button).toHaveAttribute("data-active", "false"));
		await expect(
			within(canvasElement).getByText(/Opened #10561/),
		).toBeVisible();
	},
};

export const KeyboardMovesFocusToTranscript: Story = {
	render: (args) => <Transcript {...args} position="start" />,
	play: async ({ canvasElement }) => {
		const button = await findButton(canvasElement);
		await waitFor(() => expect(button).toHaveAttribute("data-active", "true"));
		button.focus();
		await userEvent.keyboard("{Enter}");
		await expect(document.activeElement).toBe(
			within(canvasElement).getByRole("region", { name: "Messages" }),
		);
	},
};
