import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, within } from "storybook/test";
import { WorkspacePreviewProvider } from "../../providers/WorkspacePreviewProvider";
import { message, NOW, READABLE_PAGE, STATE } from "./fixtures";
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
	openTriggers: fn(),
	fileLink: fn(async () => ""),
	openFile: fn(),
};

const preview = { openPage: fn(), openWorkspace: fn() };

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
		await expect(
			canvas.queryByText("Created the automation “Watch #support”"),
		).toBeNull();
		await userEvent.click(canvas.getByText("Watch #support"));
		await expect(actions.openTriggers).toHaveBeenCalledOnce();
		const pageCards = await canvas.findAllByRole("link", {
			name: /Lisbon trip: flights and hotels/,
		});
		await expect(pageCards).toHaveLength(2);
		await userEvent.click(pageCards[0] as HTMLElement);
		await expect(preview.openPage).toHaveBeenCalledWith("lisbon-plan-ab12cd");
	},
};
