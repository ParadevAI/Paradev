import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/storyLayout";
import {
	APPS,
	EMPTY,
	FAILED,
	FILES,
	LOADING,
	LOADING_WITH_TEXT,
	LONG_NO_DESCRIPTION,
	LONG_TEXT,
	MANY,
} from "./fixtures";
import { MentionList } from "./MentionList";

/** Cut text ends in "…": the box that hides it has an ellipsis. */
async function expectEllipsisWhereCut(root: Element) {
	const cut = [...root.querySelectorAll("span")].filter(
		(element) =>
			element.scrollWidth > element.clientWidth + 1 &&
			getComputedStyle(element).textOverflow !== "ellipsis",
	);
	await expect(cut.map((element) => element.textContent)).toEqual([]);
}

async function expectWhole(element: HTMLElement) {
	await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
}

const meta = {
	title: "Chat/MentionList",
	component: MentionList,
	decorators: [
		(Story) => (
			<div
				className="rounded-2xl bg-popover p-1.5 ring-1 ring-border"
				role="listbox"
				aria-label="Suggestions"
			>
				<Story />
			</div>
		),
		paneOf(480),
	],
	args: {
		listboxId: "mentions",
		sections: [FILES, APPS],
		selectedIndex: 0,
		onHighlight: fn(),
		onSelect: fn(),
		onSelectionChange: fn(),
	},
} satisfies Meta<typeof MentionList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sections: Story = {
	play: async ({ args }) => {
		await expect(args.onSelectionChange).toHaveBeenCalledWith(FILES.entries[0]);
	},
};

export const SubmenuEntrySelected: Story = { args: { selectedIndex: 2 } };

export const NothingSelected: Story = {
	args: { selectedIndex: null },
	play: async ({ args }) => {
		await expect(args.onSelectionChange).toHaveBeenCalledWith(null);
	},
};

export const Loading: Story = {
	args: { sections: [LOADING, LOADING_WITH_TEXT], selectedIndex: null },
};

export const Failed: Story = {
	args: { sections: [FAILED, APPS], selectedIndex: null },
};

export const EmptyState: Story = {
	args: { sections: [EMPTY], selectedIndex: null },
};

export const PickWithPointer: Story = {
	play: async ({ args, canvasElement }) => {
		const option = within(canvasElement).getByRole("option", {
			name: /Sentry/,
		});
		await userEvent.hover(option);
		await expect(args.onHighlight).toHaveBeenCalledWith(4);
		await userEvent.click(option);
		await expect(args.onSelect).toHaveBeenCalledWith(APPS.entries[1]);
	},
};

export const ManyScrollsToSelection: Story = {
	args: { sections: [MANY], selectedIndex: 36 },
	play: async ({ canvasElement }) => {
		const selected = within(canvasElement).getByRole("option", {
			selected: true,
		});
		const scroller = selected.closest(".overflow-y-auto");
		if (!scroller) throw new Error("no scroller");
		await expect(selected.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			scroller.getBoundingClientRect().bottom + 1,
		);
	},
};

export const LongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { sections: [LONG_TEXT] },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("option"));
		await expectNoPageScroll(canvasElement);
		await expectEllipsisWhereCut(pane);
		await expectWhole(within(pane).getByText("reconnect.ts"));
		await expect(
			within(pane)
				.getByText(/^packages\/host/)
				.getBoundingClientRect().width,
		).toBeGreaterThanOrEqual(40);
	},
};

/** With no description, a long label uses the whole row before it ends in "…". */
export const LongLabelNoDescriptionNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { sections: [LONG_NO_DESCRIPTION] },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("option"));
		await expectNoPageScroll(canvasElement);
		await expectEllipsisWhereCut(pane);
		const [option] = within(pane).getAllByRole("option");
		const label = within(option as HTMLElement).getByText(/^relay-/);
		const row = (option as HTMLElement).getBoundingClientRect();
		const rowRight =
			row.right -
			Number.parseFloat(getComputedStyle(option as HTMLElement).paddingRight);
		await expect(label.getBoundingClientRect().right).toBeGreaterThan(
			rowRight - 2,
		);
	},
};
