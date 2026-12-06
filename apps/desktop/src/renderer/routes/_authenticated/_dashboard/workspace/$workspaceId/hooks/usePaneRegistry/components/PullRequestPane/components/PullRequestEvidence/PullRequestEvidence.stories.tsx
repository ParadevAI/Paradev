import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { PullRequestEvidence } from "./PullRequestEvidence";

const toPages = (titles: string[]) =>
	titles.map((title, index) => ({
		id: `page-${index}`,
		slug: `page-${index}`,
		title,
		thumbnailUrl:
			index % 2 === 0
				? "/fixtures/thumb-notes.jpg"
				: "/fixtures/thumb-trace.jpg",
	}));

const meta = {
	component: PullRequestEvidence,
	decorators: [
		(Story) => (
			<div className="w-full max-w-[434px]">
				<Story />
			</div>
		),
	],
	args: {
		pages: toPages(["Test Results", "Screenshots", "CDP Video"]),
		totalCount: 3,
		moreCount: 0,
		onShowMore: fn(),
		isPending: false,
		isError: false,
		onRetry: fn(),
		onOpenPage: fn(),
	},
} satisfies Meta<typeof PullRequestEvidence>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPages: Story = {};
export const NarrowRail: Story = {
	decorators: [
		(Story) => (
			<div className="w-[352px]">
				<Story />
			</div>
		),
	],
	args: {
		pages: toPages(["Test Results", "Screenshots", "CDP Video", "Perf Trace"]),
		totalCount: 4,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const first = canvas.getByText("Test Results").getBoundingClientRect();
		const fourth = canvas.getByText("Perf Trace").getBoundingClientRect();
		await expect(fourth.top).toBeGreaterThan(first.bottom);
	},
};
export const Loading: Story = {
	args: { pages: [], totalCount: undefined, isPending: true },
};
export const Failed: Story = {
	args: { pages: [], totalCount: undefined, isError: true },
};

export const MoreLinks: Story = {
	args: { totalCount: undefined, moreCount: 4 },
};
