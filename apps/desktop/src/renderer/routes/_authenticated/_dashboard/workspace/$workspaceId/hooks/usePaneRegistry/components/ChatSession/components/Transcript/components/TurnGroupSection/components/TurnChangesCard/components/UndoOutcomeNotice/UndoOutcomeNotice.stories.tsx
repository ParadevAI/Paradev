import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { LONG_PATH } from "../../../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../../../ToolCallRow/storyChecks";
import { UndoOutcomeNotice } from "./UndoOutcomeNotice";

const meta = {
	component: UndoOutcomeNotice,
	decorators: [paneDecorator],
	args: {
		outcome: {
			status: "undone",
			restored: ["src/cart/total.ts", "src/cart/discount.ts"],
			skipped: [],
		},
	},
} satisfies Meta<typeof UndoOutcomeNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Undone: Story = {};

export const UndoneOneFile: Story = {
	args: {
		outcome: { status: "undone", restored: ["src/cart/total.ts"], skipped: [] },
	},
};

export const UndoneWithSkipped: Story = {
	args: {
		outcome: {
			status: "undone",
			restored: ["src/cart/total.ts"],
			skipped: ["src/cart/discount.ts", "src/cart/legacy.ts"],
		},
	},
};

export const NothingUndone: Story = {
	args: {
		outcome: {
			status: "undone",
			restored: [],
			skipped: ["src/cart/total.ts", "src/cart/discount.ts"],
		},
	},
};

export const Failed: Story = { args: { outcome: "failed" } };

export const Unsupported: Story = { args: { outcome: "unsupported" } };

export const RefusedBusy: Story = {
	args: { outcome: { status: "refused", reason: "busy" } },
};

export const RefusedHeadMoved: Story = {
	args: { outcome: { status: "refused", reason: "head-moved" } },
};

export const RefusedMissing: Story = {
	args: { outcome: { status: "refused", reason: "missing" } },
};

export const RefusedShared: Story = {
	args: { outcome: { status: "refused", reason: "shared" } },
};

export const RefusedUnsupported: Story = {
	args: { outcome: { status: "refused", reason: "unsupported" } },
};

export const ManySkippedLongNamesNarrow: Story = {
	args: {
		outcome: {
			status: "undone",
			restored: ["src/cart/total.ts"],
			skipped: Array.from(
				{ length: 12 },
				(_, index) => `${LONG_PATH.slice(1)}.${index}`,
			),
		},
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await expectLaidOut(canvasElement);
		expectInsideBox(canvasElement);
	},
};
