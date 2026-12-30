import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, within } from "storybook/test";
import { WorkspacePreviewProvider } from "../../providers/WorkspacePreviewProvider";
import {
	AUTOMATION_CHANGE,
	message,
	NOW,
	READABLE_PAGE,
	STATE,
} from "./fixtures";
import { type MessageActions, MessageItem } from "./MessageItem";

const actions: MessageActions = {
	reply: fn(),
	edit: fn(),
	copy: fn(),
	remove: fn(),
	retry: fn(),
	discard: fn(),
	jumpTo: fn(),
	answerQuestion: fn(),
	answerForm: fn(),
	details: fn(),
	openTask: fn(),
	toggleTask: fn(),
	openTrigger: fn(),
	fileLink: fn(async () => ""),
	openFile: fn(),
};

const preview = { openPage: fn(), openWorkspace: fn(), openThread: fn() };

const CHAT_ID = "11111111-1111-4111-8111-111111111111";
const THREAD_ID = "22222222-2222-4222-8222-222222222222";

const THREAD = [
	"ask",
	"task-card",
	"page-only",
	"page-in-text",
	"automation-card",
];

const meta = {
	component: MessageItem,
	beforeEach: () => freezeTime(NOW),
	args: {
		state: STATE,
		message: message("ask"),
		first: true,
		last: true,
		isGroup: true,
		isHighlighted: false,
		actions,
	},
	render: (args) => (
		<StoryRouter>
			<StoryCloudTrpcProvider answers={{ "page.preview": () => READABLE_PAGE }}>
				<WorkspacePreviewProvider value={preview}>
					<div className="flex w-[720px] flex-col bg-background py-4">
						{THREAD.map((id, index) => (
							<MessageItem
								{...args}
								key={id}
								message={message(id)}
								first={index < 2}
								last={index !== 1}
							/>
						))}
					</div>
				</WorkspacePreviewProvider>
			</StoryCloudTrpcProvider>
		</StoryRouter>
	),
} satisfies Meta<typeof MessageItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ThreadWithCards: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const pageOnly = canvasElement.querySelector(
			'[data-message-id="page-only"]',
		);
		await expect(pageOnly?.querySelector("[data-bubble]")).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: "Turn into task" }),
		).toBeNull();
		await userEvent.click(canvas.getByText("Book the flights to Lisbon"));
		await expect(actions.openTask).toHaveBeenCalledWith("t-flights");
		await userEvent.click(
			canvas.getByText(/^Trip added a trigger: Watch #support/),
		);
		await expect(actions.openTrigger).toHaveBeenCalledWith(
			AUTOMATION_CHANGE.automationId,
		);
		const pageCards = await canvas.findAllByRole("link", {
			name: /Lisbon trip: flights and hotels/,
		});
		await expect(pageCards).toHaveLength(2);
		await userEvent.click(pageCards[0] as HTMLElement);
		await expect(preview.openPage).toHaveBeenCalledWith("lisbon-plan-ab12cd");
	},
};

const THREAD_LINK = `https://app.paradev.com/chats/${CHAT_ID}/threads/${THREAD_ID}`;

export const LinkToAThread: Story = {
	args: {
		message: {
			...message("page-in-text"),
			id: "thread-link",
			text: `I started on it in [Late check-in](${THREAD_LINK}). [](${THREAD_LINK}) needs you.`,
		},
	},
	render: (args) => (
		<StoryRouter>
			<WorkspacePreviewProvider value={preview}>
				<div className="flex w-[720px] flex-col bg-background py-4">
					<MessageItem {...args} />
				</div>
			</WorkspacePreviewProvider>
		</StoryRouter>
	),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("link", { name: "Late check-in" }),
		);
		await expect(
			within(canvasElement).getByRole("link", { name: "Thread" }),
		).toBeVisible();
		await expect(preview.openThread).toHaveBeenCalledWith({
			chatId: CHAT_ID,
			threadId: THREAD_ID,
		});
	},
};
