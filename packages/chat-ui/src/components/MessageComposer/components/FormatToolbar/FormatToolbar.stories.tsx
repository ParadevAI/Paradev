import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/storyLayout";
import { FormatToolbar } from "./FormatToolbar";
import { StoryEditor } from "./storyEditor";

const meta = {
	title: "Chat/FormatToolbar",
	component: FormatToolbar,
	decorators: [
		(Story) => (
			<StoryEditor label="Message" text="Ship the relay fix in the next canary">
				<Story />
			</StoryEditor>
		),
		paneOf(560),
	],
} satisfies Meta<typeof FormatToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

async function selectText(canvasElement: HTMLElement) {
	await userEvent.tripleClick(
		within(canvasElement).getByText("Ship the relay fix in the next canary"),
	);
}

export const Idle: Story = {};

export const BoldSelection: Story = {
	play: async ({ canvasElement }) => {
		await selectText(canvasElement);
		const bold = within(canvasElement).getByRole("button", { name: "Bold" });
		await userEvent.click(bold);
		await waitFor(() => expect(bold).toHaveAttribute("aria-pressed", "true"));
		await expect(
			canvasElement.querySelector("strong, .font-bold, b"),
		).not.toBeNull();
	},
};

export const BulletedList: Story = {
	play: async ({ canvasElement }) => {
		await selectText(canvasElement);
		const list = within(canvasElement).getByRole("button", {
			name: "Bulleted list",
		});
		await userEvent.click(list);
		await waitFor(() => expect(list).toHaveAttribute("aria-pressed", "true"));
		await expect(canvasElement.querySelector("ul")).not.toBeNull();
	},
};

export const CodeBlock: Story = {
	play: async ({ canvasElement }) => {
		await selectText(canvasElement);
		const code = within(canvasElement).getByRole("button", {
			name: "Code block",
		});
		await userEvent.click(code);
		await waitFor(() => expect(code).toHaveAttribute("aria-pressed", "true"));
	},
};

export const TooltipWithShortcut: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "Italic" }),
		);
		const tip = await within(document.body).findByRole(
			"tooltip",
			{},
			{ timeout: 2000 },
		);
		await expect(tip).toHaveTextContent(/Italic/);
	},
};

export const Narrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("button"));
		await expectNoPageScroll(canvasElement);
	},
};
