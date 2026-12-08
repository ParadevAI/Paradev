import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { fn } from "storybook/test";
import { toolTitle } from "../../../../utils/toolTitle";
import { TOOLS, toolCall } from "../../fixtures";
import { expectLaidOut, NARROW_PANE, paneDecorator } from "../../storyChecks";
import { FileChangeTitle } from "./FileChangeTitle";

/** Translates the verb at render, so a locale switch changes it. */
function TranslatedFileChangeTitle(
	props: Omit<ComponentProps<typeof FileChangeTitle>, "verb">,
) {
	return <FileChangeTitle {...props} verb={toolTitle(props.item).label} />;
}

function argsFor(item = TOOLS.edited) {
	const { change } = toolTitle(item);
	if (!change) throw new Error("The fixture must change one file.");
	return {
		change,
		item,
		running: item.status === "running",
		onToggle: fn(),
	};
}

const meta = {
	component: TranslatedFileChangeTitle,
	decorators: [
		(Story) => (
			<span className="flex min-w-0 items-center gap-1.5 text-foreground/50 text-sm">
				<Story />
			</span>
		),
		paneDecorator,
	],
	args: argsFor(),
} satisfies Meta<typeof TranslatedFileChangeTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Edited: Story = {};

export const Editing: Story = { args: argsFor(TOOLS.editing) };

export const Created: Story = { args: argsFor(TOOLS.created) };

export const Deleted: Story = { args: argsFor(TOOLS.deleted) };

/** A file chip with no diff body is plain text, not a button. */
export const NoDiff: Story = {
	args: {
		...argsFor(),
		item: toolCall({ id: "tool-no-diff", content: [] }),
	},
};

export const LongPathNarrow: Story = {
	args: argsFor(TOOLS.editLongPath),
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
