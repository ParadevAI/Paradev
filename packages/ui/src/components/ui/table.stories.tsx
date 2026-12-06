import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	Table,
	TableBody,
	TableCaption,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "./table";

const meta = {
	title: "UI/Table",
	component: Table,
	decorators: [
		(Story) => (
			<div className="max-w-5xl bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

const PULL_REQUESTS = [
	{
		number: 4821,
		title: "fix(terminal): keep scroll position on resize",
		workspace: "terminal-scroll-fix",
		status: "Open",
		changes: "+128 −34",
	},
	{
		number: 4817,
		title: "feat(billing): show cloud usage by workspace",
		workspace: "cloud-usage-breakdown",
		status: "In review",
		changes: "+912 −207",
	},
	{
		number: 4809,
		title: "chore(deps): upgrade Storybook to version 11",
		workspace: "storybook-upgrade",
		status: "Merged",
		changes: "+56 −61",
	},
	{
		number: 4802,
		title: "fix(agents): stop the session when the workspace is archived",
		workspace: "archive-stops-session",
		status: "Draft",
		changes: "+41 −9",
	},
];

const USAGE = [
	{ workspace: "cloud-usage-breakdown", hours: "42.5", cost: "$2.55" },
	{ workspace: "terminal-scroll-fix", hours: "18.0", cost: "$1.08" },
	{ workspace: "storybook-upgrade", hours: "6.5", cost: "$0.39" },
];

function PullRequestRows({ selected }: { selected?: number }) {
	return (
		<TableBody>
			{PULL_REQUESTS.map((pullRequest) => (
				<TableRow
					key={pullRequest.number}
					data-state={pullRequest.number === selected ? "selected" : undefined}
				>
					<TableCell className="font-mono text-muted-foreground">
						#{pullRequest.number}
					</TableCell>
					<TableCell className="font-medium">{pullRequest.title}</TableCell>
					<TableCell>{pullRequest.workspace}</TableCell>
					<TableCell>{pullRequest.status}</TableCell>
					<TableCell className="text-right font-mono">
						{pullRequest.changes}
					</TableCell>
				</TableRow>
			))}
		</TableBody>
	);
}

function PullRequestHeader() {
	return (
		<TableHeader>
			<TableRow>
				<TableHead className="w-20">Number</TableHead>
				<TableHead>Title</TableHead>
				<TableHead>Workspace</TableHead>
				<TableHead>Status</TableHead>
				<TableHead className="text-right">Changes</TableHead>
			</TableRow>
		</TableHeader>
	);
}

export const PullRequests: Story = {
	render: (args) => (
		<Table {...args}>
			<PullRequestHeader />
			<PullRequestRows />
		</Table>
	),
};

export const SelectedRow: Story = {
	render: (args) => (
		<Table {...args}>
			<PullRequestHeader />
			<PullRequestRows selected={4817} />
		</Table>
	),
};

export const WithFooterAndCaption: Story = {
	render: (args) => (
		<Table {...args}>
			<TableCaption>Cloud usage from 1 to 30 November 2026.</TableCaption>
			<TableHeader>
				<TableRow>
					<TableHead>Workspace</TableHead>
					<TableHead className="text-right">GB-hours</TableHead>
					<TableHead className="text-right">Cost</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{USAGE.map((row) => (
					<TableRow key={row.workspace}>
						<TableCell className="font-medium">{row.workspace}</TableCell>
						<TableCell className="text-right font-mono">{row.hours}</TableCell>
						<TableCell className="text-right font-mono">{row.cost}</TableCell>
					</TableRow>
				))}
			</TableBody>
			<TableFooter>
				<TableRow>
					<TableCell>Total</TableCell>
					<TableCell className="text-right font-mono">67.0</TableCell>
					<TableCell className="text-right font-mono">$4.02</TableCell>
				</TableRow>
			</TableFooter>
		</Table>
	),
};

export const Empty: Story = {
	render: (args) => (
		<Table {...args}>
			<PullRequestHeader />
			<TableBody>
				<TableRow>
					<TableCell
						colSpan={5}
						className="h-24 text-center text-muted-foreground"
					>
						No pull requests in this project.
					</TableCell>
				</TableRow>
			</TableBody>
		</Table>
	),
};

export const HorizontalScroll: Story = {
	args: { containerClassName: "rounded-md border" },
	decorators: [
		(Story) => (
			<div className="w-96">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<Table {...args}>
			<PullRequestHeader />
			<PullRequestRows />
		</Table>
	),
};
