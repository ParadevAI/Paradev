import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UserContent } from "@superset/chat/protocol";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { PendingPromptsView } from "./PendingPromptsView";

const text = (value: string): UserContent[] => [{ type: "text", text: value }];

const LONG =
	"Read the failing test output, find which change in the last three commits broke the login flow on narrow windows, and fix it without changing the public API of the auth package";
const UNBROKEN =
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/components/VeryLongComponentName/VeryLongComponentName.tsx";

const meta = {
	component: PendingPromptsView,
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	decorators: [
		(Story, { parameters }) => (
			<div
				className="flex h-[32rem] flex-col border"
				data-testid="pane"
				style={{ width: parameters.paneWidth ?? 720 }}
			>
				<Story />
			</div>
		),
	],
	args: { prompts: [text("Fix the flaky login test")] },
} satisfies Meta<typeof PendingPromptsView>;

export default meta;
type Story = StoryObj<typeof meta>;

const pane = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=pane]") ?? canvasElement;

const check = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
	expectInsideBox(pane(canvasElement));
	expectNoSqueezedText(pane(canvasElement));
	expectNoPageScroll();
};

export const Delivering: Story = {};

export const WithStatus: Story = {
	args: {
		status: (
			<p className="text-muted-foreground text-sm">Starting the agent…</p>
		),
	},
};

export const Empty: Story = { args: { prompts: [] } };

export const ManyPrompts: Story = {
	args: {
		prompts: Array.from({ length: 12 }, (_, index) =>
			text(`${index + 1}. ${LONG}`),
		),
	},
	play: check,
};

export const LongText: Story = {
	args: { prompts: [text(LONG), text(`${LONG}\n\n${LONG}`)] },
	play: check,
};

export const UnbrokenText: Story = {
	args: { prompts: [text(UNBROKEN)] },
	play: check,
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: { prompts: [text(LONG), text(UNBROKEN)] },
	play: check,
};

export const Wide: Story = {
	parameters: {
		paneWidth: 1200,
		layoutChecks: {
			wide: "The pane is as wide as the canvas, plus the frame padding",
		},
	},
	args: { prompts: [text(LONG), text(UNBROKEN)] },
	play: check,
};
