import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import type { PageFindState } from "../../hooks/usePageFind/utils/pageFindState";
import { PageFindBar } from "./PageFindBar";

const state = (overrides: Partial<PageFindState> = {}): PageFindState => ({
	open: true,
	query: "",
	result: null,
	availability: "available",
	focusRequest: 1,
	frameEpoch: 1,
	...overrides,
});

const meta = {
	title: "Page comments/Find bar",
	component: PageFindBar,
	decorators: [
		(Story) => (
			<div className="relative h-24 bg-muted/40">
				<Story />
			</div>
		),
	],
	args: {
		state: state(),
		className: "top-3",
		onQueryChange: fn(),
		onNext: fn(),
		onPrevious: fn(),
		onClose: fn(),
	},
} satisfies Meta<typeof PageFindBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Matches: Story = {
	args: {
		state: state({
			query: "activation",
			result: { total: 3, index: 1, capped: false },
		}),
	},
};

export const NoResults: Story = {
	args: {
		state: state({
			query: "retention",
			result: { total: 0, index: -1, capped: false },
		}),
	},
};

/** More matches than the page keeps: the total is a floor. */
export const Capped: Story = {
	args: {
		state: state({
			query: "e",
			result: { total: 1000, index: 11, capped: true },
		}),
	},
};

/** A page served before find existed cannot answer. */
export const Unavailable: Story = {
	args: { state: state({ availability: "unavailable" }) },
};
