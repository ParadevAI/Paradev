import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	Carousel,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "./carousel";

const SLIDES = [
	{
		title: "Run agents in parallel",
		body: "Each workspace is its own branch and worktree, so agents never touch the same files.",
	},
	{
		title: "Review the diff",
		body: "Read every change next to the terminal before you open a pull request.",
	},
	{
		title: "Ship from your phone",
		body: "Approve a plan or merge a pull request from the mobile app.",
	},
	{
		title: "Move to the cloud",
		body: "Start a cloud workspace when your laptop is busy or closed.",
	},
	{
		title: "Automate the routine",
		body: "Schedule an agent to update dependencies or triage new issues.",
	},
];

function Slides({ itemClassName }: { itemClassName?: string }) {
	return (
		<>
			<CarouselContent>
				{SLIDES.map((slide, index) => (
					<CarouselItem key={slide.title} className={itemClassName}>
						<div className="bg-card flex h-40 flex-col justify-between rounded-lg border p-4">
							<span className="text-muted-foreground text-xs tabular-nums">
								{index + 1} / {SLIDES.length}
							</span>
							<div>
								<p className="text-sm font-medium">{slide.title}</p>
								<p className="text-muted-foreground mt-1 text-xs">
									{slide.body}
								</p>
							</div>
						</div>
					</CarouselItem>
				))}
			</CarouselContent>
			<CarouselPrevious />
			<CarouselNext />
		</>
	);
}

const meta = {
	title: "UI/Carousel",
	component: Carousel,
	decorators: [
		(Story) => (
			<div className="bg-background px-24 py-20 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		className: "w-80",
		"aria-label": "Product tour",
		opts: { duration: 0 },
		children: <Slides />,
	},
} satisfies Meta<typeof Carousel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstSlide: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Next slide" })).toBeEnabled(),
		);
		await expect(
			canvas.getByRole("button", { name: "Previous slide" }),
		).toBeDisabled();
	},
};

export const LastSlide: Story = {
	args: { opts: { duration: 0, startIndex: SLIDES.length - 1 } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Previous slide" }),
			).toBeEnabled(),
		);
		await expect(
			canvas.getByRole("button", { name: "Next slide" }),
		).toBeDisabled();
	},
};

export const AfterNext: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const next = canvas.getByRole("button", { name: "Next slide" });
		await waitFor(() => expect(next).toBeEnabled());
		await userEvent.click(next);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Previous slide" }),
			).toBeEnabled(),
		);
	},
};

export const SeveralPerView: Story = {
	args: {
		className: "w-[44rem]",
		opts: { duration: 0, align: "start" },
		children: <Slides itemClassName="basis-1/3" />,
	},
};

export const Loop: Story = {
	args: { opts: { duration: 0, loop: true } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Previous slide" }),
			).toBeEnabled(),
		);
	},
};

export const Vertical: Story = {
	args: {
		orientation: "vertical",
		children: (
			<>
				<CarouselContent className="h-44">
					{SLIDES.map((slide) => (
						<CarouselItem key={slide.title}>
							<div className="bg-card flex h-40 flex-col justify-end rounded-lg border p-4">
								<p className="text-sm font-medium">{slide.title}</p>
								<p className="text-muted-foreground mt-1 text-xs">
									{slide.body}
								</p>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
				<CarouselPrevious />
				<CarouselNext />
			</>
		),
	},
};
