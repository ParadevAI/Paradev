import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/storyLayout";
import { APPS, FAILED, FILES, LONG_TEXT } from "../MentionList/fixtures";
import { MentionMenu, type MentionMenuProps } from "./MentionMenu";

const meta = {
	title: "Chat/MentionMenu",
	component: MentionMenu,
	decorators: [paneOf(480)],
	args: {
		sections: [FILES, APPS],
		selectedIndex: 0,
		onHighlight: fn(),
		onSelect: fn(),
	},
} satisfies Meta<typeof MentionMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("listbox"),
		).toHaveAccessibleName("Suggestions");
	},
};

/** No sections: only the hidden live region stays. */
export const Closed: Story = { args: { sections: [] } };

export const WithHeader: Story = {
	args: {
		label: "Files",
		header: (
			<div className="px-3 pt-1.5 pb-1 text-muted-foreground text-xs">
				src / relay
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("dialog"),
		).toHaveAccessibleName("Files");
	},
};

export const ProviderFailed: Story = {
	args: { sections: [FAILED, APPS], selectedIndex: null },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
			"Slack: search failed",
		);
	},
};

function WithEditor(args: MentionMenuProps) {
	const [owner, setOwner] = useState<HTMLTextAreaElement | null>(null);
	return (
		<>
			<textarea
				aria-label="Message"
				className="mb-2 rounded-md border border-border px-2 py-1"
				defaultValue="@re"
				ref={setOwner}
			/>
			<MentionMenu {...args} activeDescendantOwner={owner} />
		</>
	);
}

export const ActiveDescendantOnEditor: Story = {
	args: { selectedIndex: 1 },
	render: (args) => <WithEditor {...args} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const selected = canvas.getByRole("option", { selected: true });
		await waitFor(() =>
			expect(canvas.getByRole("textbox")).toHaveAttribute(
				"aria-activedescendant",
				selected.id,
			),
		);
	},
};

export const LongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { sections: [LONG_TEXT, FILES] },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("option"));
		await expectNoPageScroll(canvasElement);
	},
};
