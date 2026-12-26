import type { Meta, StoryObj } from "@storybook/react-vite";
import { Skeleton } from "./skeleton";

const meta = {
	title: "UI/Skeleton",
	component: Skeleton,
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Line: Story = { args: { className: "h-4 w-48" } };

export const Paragraph: Story = {
	render: () => (
		<div className="space-y-2">
			<Skeleton className="h-4 w-full" />
			<Skeleton className="h-4 w-full" />
			<Skeleton className="h-4 w-2/3" />
		</div>
	),
};

export const MemberRow: Story = {
	render: () => (
		<div className="flex items-center gap-3">
			<Skeleton className="size-10 rounded-full" />
			<div className="flex-1 space-y-2">
				<Skeleton className="h-4 w-40" />
				<Skeleton className="h-3 w-56" />
			</div>
		</div>
	),
};

export const WorkspaceList: Story = {
	render: () => (
		<div className="space-y-3">
			{["w-44", "w-56", "w-36", "w-52"].map((width) => (
				<div key={width} className="flex items-center gap-2">
					<Skeleton className="size-4 rounded-sm" />
					<Skeleton className={`h-4 ${width}`} />
					<Skeleton className="ml-auto h-4 w-10" />
				</div>
			))}
		</div>
	),
};

export const PullRequestCard: Story = {
	render: () => (
		<div className="space-y-4 rounded-lg border p-4">
			<Skeleton className="h-5 w-3/4" />
			<Skeleton className="h-24 w-full" />
			<div className="flex justify-end gap-2">
				<Skeleton className="h-8 w-20" />
				<Skeleton className="h-8 w-28" />
			</div>
		</div>
	),
};
