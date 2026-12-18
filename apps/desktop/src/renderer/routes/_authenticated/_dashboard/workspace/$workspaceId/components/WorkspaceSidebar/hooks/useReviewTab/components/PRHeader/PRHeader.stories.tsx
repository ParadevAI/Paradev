import type { Meta, StoryObj } from "@storybook/react-vite";
import { PRHeader } from "./PRHeader";

const meta = {
	component: PRHeader,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		pr: {
			number: 7012,
			url: "https://github.com/acme/app/pull/7012",
			title: "Hide the review badge on a merged pull request",
			state: "open",
			reviewDecision: "pending",
			checksStatus: "none",
			checks: [],
		},
	},
} satisfies Meta<typeof PRHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReviewPending: Story = {};

export const Approved: Story = {
	args: { pr: { ...meta.args.pr, reviewDecision: "approved" } },
};

export const ChangesRequested: Story = {
	args: { pr: { ...meta.args.pr, reviewDecision: "changes_requested" } },
};

export const MergedWithoutReview: Story = {
	args: { pr: { ...meta.args.pr, state: "merged" } },
};
