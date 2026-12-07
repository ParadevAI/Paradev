import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { fileName } from "../../../../utils/fileChange";
import {
	diffContent,
	LONG_PATH,
	LONG_WORD,
	longDiffContent,
} from "../../fixtures";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneDecorator,
} from "../../storyChecks";
import { FileChangePreview } from "./FileChangePreview";

const content = diffContent();

const meta = {
	component: FileChangePreview,
	decorators: [
		(Story) => (
			<span className="flex min-w-0 items-center gap-1.5 text-sm">
				<Story />
			</span>
		),
		paneDecorator,
	],
	args: {
		change: {
			kind: "modified",
			path: content.path,
			name: fileName(content.path),
		},
		content,
		status: "completed",
		stats: { additions: 3, deletions: 3 },
		onClick: fn(),
		openDelay: 0,
		closeDelay: 0,
		children: "total.ts",
	},
} satisfies Meta<typeof FileChangePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openPreview(canvasElement: HTMLElement, name: string) {
	await userEvent.tab();
	await expect(
		within(canvasElement).getByRole("button", { name }),
	).toHaveFocus();
	const heading = await within(document.body).findByText(
		/^(Change preview|Attempted changes)$/,
	);
	const card = heading.parentElement as HTMLElement;
	await waitFor(() => expect(card).toBeVisible());
	return card;
}

export const Chip: Story = {};

export const PreviewOnFocus: Story = {
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, "total.ts");
	},
};

export const AttemptedPreview: Story = {
	args: { status: "failed" },
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, "total.ts");
	},
};

export const NoStats: Story = {
	args: { stats: null },
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, "total.ts");
	},
};

export const NewFilePreview: Story = {
	args: {
		change: {
			kind: "added",
			path: "/repo/src/cart/discount.ts",
			name: "discount.ts",
		},
		content: diffContent("/repo/src/cart/discount.ts", null),
		stats: { additions: 5, deletions: 0 },
		children: "discount.ts",
	},
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, "discount.ts");
	},
};

export const ManyLinesPreview: Story = {
	args: {
		content: longDiffContent(),
		change: {
			kind: "modified",
			path: "/repo/src/cart/prices.ts",
			name: "prices.ts",
		},
		stats: { additions: 30, deletions: 30 },
		children: "prices.ts",
	},
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, "prices.ts");
	},
};

export const LongPathNarrow: Story = {
	args: {
		change: { kind: "modified", path: LONG_PATH, name: fileName(LONG_PATH) },
		content: diffContent(
			LONG_PATH,
			`const a = 1;\n`,
			`const a = "${LONG_WORD}";\n`,
		),
		children: fileName(LONG_PATH),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, fileName(LONG_PATH));
		await expectInside(
			canvasElement.querySelector("[data-story-pane]") ?? canvasElement,
		);
		await expectNoPageScroll();
	},
};

/** Known bug: the name does not shrink, so it pushes the diff stats out of the card. */
export const LongFileNamePreview: Story = {
	args: LongPathNarrow.args,
	play: async ({ canvasElement }) => {
		await openPreview(canvasElement, fileName(LONG_PATH));
	},
};
