import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { LONG_PROMPT } from "../../fixtures";
import { DrawerSection } from "./DrawerSection";

const rows = (count: number, text = "Run the linter after the change") =>
	Array.from({ length: count }, (_, index) => (
		<div
			aria-selected={false}
			className="truncate px-2.5 py-1 text-sm"
			// biome-ignore lint/suspicious/noArrayIndexKey: fixed fixture rows
			key={index}
			role="option"
			tabIndex={-1}
		>
			{`${index + 1}. ${text}`}
		</div>
	));

const meta = {
	component: DrawerSection,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="flex flex-col rounded-t-2xl border bg-muted/40"
				data-testid="frame"
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		maxHeight: "13.5rem",
		stopKey: "header:queued",
		tabbable: true,
		title: "Queued",
		count: 3,
		expanded: true,
		onToggle: fn(),
		children: rows(3),
	},
} satisfies Meta<typeof DrawerSection>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Expanded: Story = {
	play: async ({ args, canvasElement }) => {
		const header = within(canvasElement).getByRole("button", {
			name: (name) => name.startsWith(args.title),
		});
		await expectReachableByTab(header, 2);
		await userEvent.keyboard("{Enter}");
		await expect(args.onToggle).toHaveBeenCalled();
	},
};

export const Collapsed: Story = { args: { expanded: false } };

export const NoHeader: Story = {
	args: { showHeader: false, count: 1, children: rows(1) },
};

export const WithBanner: Story = {
	args: {
		banner: (
			<div className="border-b px-3 py-1.5 text-muted-foreground text-sm">
				Queue paused because you interrupted
			</div>
		),
	},
};

export const ManyRowsScroll: Story = {
	args: { count: 40, children: rows(40, LONG_PROMPT) },
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: { count: 1200, children: rows(5, LONG_PROMPT) },
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
