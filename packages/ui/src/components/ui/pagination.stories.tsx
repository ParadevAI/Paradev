import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from "./pagination";

const meta = {
	title: "UI/Pagination",
	component: Pagination,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

const disabledLink = "pointer-events-none opacity-50";

export const MiddlePage: Story = {
	render: (args) => (
		<Pagination {...args}>
			<PaginationContent>
				<PaginationItem>
					<PaginationPrevious href="#page-6" />
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-1">1</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationEllipsis />
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-6">6</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-7" isActive>
						7
					</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-8">8</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationEllipsis />
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-24">24</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationNext href="#page-8" />
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	),
	play: async ({ canvasElement }) => {
		const labels = within(canvasElement).getAllByText("More pages");
		await expect(labels).toHaveLength(2);
		for (const label of labels) {
			await expect(label.closest("[aria-hidden]")).toBeNull();
		}
	},
};

export const FirstPage: Story = {
	render: (args) => (
		<Pagination {...args}>
			<PaginationContent>
				<PaginationItem>
					<PaginationPrevious
						aria-disabled
						tabIndex={-1}
						className={disabledLink}
					/>
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-1" isActive>
						1
					</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-2">2</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-3">3</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationEllipsis />
				</PaginationItem>
				<PaginationItem>
					<PaginationNext href="#page-2" />
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	),
};

export const LastPage: Story = {
	render: (args) => (
		<Pagination {...args}>
			<PaginationContent>
				<PaginationItem>
					<PaginationPrevious href="#page-23" />
				</PaginationItem>
				<PaginationItem>
					<PaginationEllipsis />
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-23">23</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationLink href="#page-24" isActive>
						24
					</PaginationLink>
				</PaginationItem>
				<PaginationItem>
					<PaginationNext
						aria-disabled
						tabIndex={-1}
						className={disabledLink}
					/>
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	),
};

export const PreviousAndNextOnly: Story = {
	render: (args) => (
		<Pagination {...args}>
			<PaginationContent className="w-full justify-between">
				<PaginationItem>
					<PaginationPrevious href="#older" />
				</PaginationItem>
				<PaginationItem className="text-muted-foreground text-sm">
					Pull requests 26 to 50 of 312
				</PaginationItem>
				<PaginationItem>
					<PaginationNext href="#newer" />
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	),
	decorators: [
		(Story) => (
			<div className="w-[480px]">
				<Story />
			</div>
		),
	],
};

export const SmallLinks: Story = {
	render: (args) => (
		<Pagination {...args}>
			<PaginationContent>
				{[1, 2, 3, 4, 5].map((page) => (
					<PaginationItem key={page}>
						<PaginationLink
							href={`#page-${page}`}
							size="icon-xs"
							isActive={page === 2}
						>
							{page}
						</PaginationLink>
					</PaginationItem>
				))}
			</PaginationContent>
		</Pagination>
	),
};
