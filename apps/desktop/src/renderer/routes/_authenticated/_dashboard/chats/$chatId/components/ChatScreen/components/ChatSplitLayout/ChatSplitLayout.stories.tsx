import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useRef } from "react";
import { expect, fireEvent, waitFor, within } from "storybook/test";
import {
	DEFAULT_SIDE_PANEL_WIDTH,
	MIN_SIDE_PANEL_WIDTH,
	useChatSidePanelStore,
} from "../../stores/chatSidePanelStore";
import { ChatSplitLayout } from "./ChatSplitLayout";

interface RowProps
	extends Pick<ComponentProps<typeof ChatSplitLayout>, "side" | "mode"> {
	rowWidth: number;
}

function Row({ rowWidth, ...layout }: RowProps) {
	const activeAreaRef = useRef<"center" | "right">("center");
	return (
		<div className="flex h-[480px] bg-background" style={{ width: rowWidth }}>
			<ChatSplitLayout {...layout} activeAreaRef={activeAreaRef}>
				<div className="p-4 text-sm">The conversation</div>
			</ChatSplitLayout>
		</div>
	);
}

const meta = {
	component: Row,
	args: {
		rowWidth: 1000,
		mode: "open",
		side: <aside className="h-full w-full p-4 text-sm">Triggers</aside>,
	},
	beforeEach: () => {
		useChatSidePanelStore.setState({ width: DEFAULT_SIDE_PANEL_WIDTH });
	},
} satisfies Meta<typeof Row>;

export default meta;
type Story = StoryObj<typeof meta>;

const dragBy = (handle: HTMLElement, distance: number) => {
	const from = handle.getBoundingClientRect().left;
	fireEvent.mouseDown(handle, { clientX: from });
	fireEvent.mouseMove(document, { clientX: from + distance });
};

export const DraggedWider: Story = {
	play: async ({ canvasElement }) => {
		const handle = within(canvasElement).getByRole("separator");
		dragBy(handle, -120);
		fireEvent.mouseUp(document);
		await waitFor(() =>
			expect(useChatSidePanelStore.getState().width).toBe(
				DEFAULT_SIDE_PANEL_WIDTH + 120,
			),
		);
		dragBy(handle, 600);
		fireEvent.mouseUp(document);
		await waitFor(() =>
			expect(useChatSidePanelStore.getState().width).toBe(MIN_SIDE_PANEL_WIDTH),
		);
	},
};

export const PageDoesNotStopADrag: Story = {
	args: {
		side: (
			<iframe
				title="Q3 plan"
				srcDoc="<p>Q3 plan</p>"
				className="h-full w-full"
			/>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const page = canvas.getByTitle("Q3 plan");
		dragBy(canvas.getByRole("separator"), 40);
		await waitFor(() => expect(page).toHaveStyle({ pointerEvents: "none" }));
		fireEvent.mouseUp(document);
		await waitFor(() => expect(page).toHaveStyle({ pointerEvents: "auto" }));
	},
};

export const LeavesTheThreadRoomInASmallWindow: Story = {
	args: { rowWidth: 760 },
	beforeEach: () => {
		useChatSidePanelStore.setState({ width: 600 });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByText("The conversation").getBoundingClientRect().width,
			).toBeGreaterThanOrEqual(320),
		);
	},
};

export const ATooSmallWindowDoesNotChangeTheWidth: Story = {
	args: { rowWidth: 560 },
	beforeEach: () => {
		useChatSidePanelStore.setState({ width: 600 });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		dragBy(canvas.getByRole("separator"), 80);
		fireEvent.mouseUp(document);
		expect(useChatSidePanelStore.getState().width).toBe(600);
	},
};

export const FullWidth: Story = { args: { mode: "expanded" } };
