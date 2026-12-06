import type { Meta, StoryObj } from "@storybook/react-vite";
import { BotIcon, TerminalIcon } from "lucide-react";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Line,
	LineChart,
	Pie,
	PieChart,
	XAxis,
} from "recharts";
import { expect, within } from "storybook/test";
import {
	type ChartConfig,
	ChartContainer,
	ChartLegend,
	ChartLegendContent,
	ChartTooltip,
	ChartTooltipContent,
} from "./chart";

const RUNS_BY_DAY = [
	{ day: "Oct 5", claude: 18, codex: 7 },
	{ day: "Oct 6", claude: 24, codex: 11 },
	{ day: "Oct 7", claude: 21, codex: 9 },
	{ day: "Oct 8", claude: 32, codex: 14 },
	{ day: "Oct 9", claude: 27, codex: 12 },
	{ day: "Oct 10", claude: 9, codex: 3 },
	{ day: "Oct 11", claude: 6, codex: 2 },
];

const SPEND_BY_DAY = [
	{ day: "Oct 5", spend: 4.2 },
	{ day: "Oct 6", spend: 6.85 },
	{ day: "Oct 7", spend: 5.1 },
	{ day: "Oct 8", spend: 9.4 },
	{ day: "Oct 9", spend: 7.75 },
	{ day: "Oct 10", spend: 1.9 },
	{ day: "Oct 11", spend: 1.2 },
];

const RUNS_BY_AGENT = [
	{ agent: "claude", runs: 137, fill: "var(--color-claude)" },
	{ agent: "codex", runs: 58, fill: "var(--color-codex)" },
	{ agent: "gemini", runs: 21, fill: "var(--color-gemini)" },
];

const agentConfig = {
	claude: { label: "Claude Code", color: "var(--chart-1)" },
	codex: { label: "Codex", color: "var(--chart-2)" },
	gemini: { label: "Gemini CLI", color: "var(--chart-4)" },
} satisfies ChartConfig;

const meta = {
	title: "UI/Chart",
	component: ChartContainer,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="w-[36rem]">
					<Story />
				</div>
			</div>
		),
	],
	args: {
		config: agentConfig,
		children: (
			<BarChart accessibilityLayer data={RUNS_BY_DAY}>
				<CartesianGrid vertical={false} />
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartLegend content={<ChartLegendContent />} />
				<Bar
					dataKey="claude"
					stackId="runs"
					fill="var(--color-claude)"
					isAnimationActive={false}
				/>
				<Bar
					dataKey="codex"
					stackId="runs"
					fill="var(--color-codex)"
					radius={[4, 4, 0, 0]}
					isAnimationActive={false}
				/>
			</BarChart>
		),
	},
} satisfies Meta<typeof ChartContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StackedBarsWithLegend: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Claude Code"),
		).toBeVisible();
	},
};

export const TooltipDot: Story = {
	args: {
		children: (
			<BarChart accessibilityLayer data={RUNS_BY_DAY}>
				<CartesianGrid vertical={false} />
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartTooltip
					defaultIndex={3}
					isAnimationActive={false}
					content={<ChartTooltipContent />}
				/>
				<Bar
					dataKey="claude"
					fill="var(--color-claude)"
					radius={4}
					isAnimationActive={false}
				/>
				<Bar
					dataKey="codex"
					fill="var(--color-codex)"
					radius={4}
					isAnimationActive={false}
				/>
			</BarChart>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Claude Code")).toBeVisible();
		await expect(canvas.getByText("32")).toBeVisible();
	},
};

export const TooltipLine: Story = {
	args: {
		children: (
			<LineChart
				accessibilityLayer
				data={RUNS_BY_DAY}
				margin={{ top: 8, left: 16, right: 16 }}
			>
				<CartesianGrid vertical={false} />
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartTooltip
					defaultIndex={1}
					isAnimationActive={false}
					content={<ChartTooltipContent indicator="line" />}
				/>
				<Line
					dataKey="claude"
					type="monotone"
					stroke="var(--color-claude)"
					strokeWidth={2}
					dot={false}
					isAnimationActive={false}
				/>
				<Line
					dataKey="codex"
					type="monotone"
					stroke="var(--color-codex)"
					strokeWidth={2}
					dot={false}
					isAnimationActive={false}
				/>
			</LineChart>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(await within(canvasElement).findByText("Codex")).toBeVisible();
	},
};

export const TooltipDashedSingleSeries: Story = {
	args: {
		config: {
			spend: { label: "Cloud spend (USD)", color: "var(--chart-2)" },
		},
		children: (
			<LineChart
				accessibilityLayer
				data={SPEND_BY_DAY}
				margin={{ top: 8, left: 16, right: 16 }}
			>
				<CartesianGrid vertical={false} />
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartTooltip
					defaultIndex={3}
					isAnimationActive={false}
					content={<ChartTooltipContent indicator="dashed" />}
				/>
				<Line
					dataKey="spend"
					type="linear"
					stroke="var(--color-spend)"
					strokeWidth={2}
					isAnimationActive={false}
				/>
			</LineChart>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Cloud spend (USD)"),
		).toBeVisible();
	},
};

export const TooltipCustomFormatter: Story = {
	args: {
		config: {
			spend: { label: "Cloud spend", color: "var(--chart-2)" },
		},
		children: (
			<BarChart accessibilityLayer data={SPEND_BY_DAY}>
				<CartesianGrid vertical={false} />
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartTooltip
					defaultIndex={1}
					isAnimationActive={false}
					content={
						<ChartTooltipContent
							hideIndicator
							labelFormatter={(label) => `Monday, ${label}`}
							formatter={(value) => (
								<span className="font-mono tabular-nums">
									${Number(value).toFixed(2)} of cloud usage
								</span>
							)}
						/>
					}
				/>
				<Bar
					dataKey="spend"
					fill="var(--color-spend)"
					radius={4}
					isAnimationActive={false}
				/>
			</BarChart>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("$6.85 of cloud usage"),
		).toBeVisible();
	},
};

export const PieWithNameKey: Story = {
	args: {
		className: "mx-auto aspect-square max-h-72",
		children: (
			<PieChart>
				<ChartTooltip
					defaultIndex={0}
					isAnimationActive={false}
					content={<ChartTooltipContent hideLabel nameKey="agent" />}
				/>
				<Pie
					data={RUNS_BY_AGENT}
					dataKey="runs"
					nameKey="agent"
					innerRadius={50}
					isAnimationActive={false}
				/>
				<ChartLegend content={<ChartLegendContent nameKey="agent" />} />
			</PieChart>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Gemini CLI"),
		).toBeVisible();
	},
};

export const ThemedColorsAndIcons: Story = {
	args: {
		config: {
			claude: {
				label: "Claude Code",
				icon: BotIcon,
				theme: { light: "#b45309", dark: "#fbbf24" },
			},
			codex: {
				label: "Codex",
				icon: TerminalIcon,
				theme: { light: "#0f766e", dark: "#5eead4" },
			},
		},
		children: (
			<BarChart accessibilityLayer data={RUNS_BY_DAY}>
				<CartesianGrid vertical={false} />
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartLegend
					verticalAlign="top"
					content={<ChartLegendContent verticalAlign="top" />}
				/>
				<ChartTooltip
					defaultIndex={4}
					isAnimationActive={false}
					content={<ChartTooltipContent />}
				/>
				<Bar
					dataKey="claude"
					fill="var(--color-claude)"
					radius={4}
					isAnimationActive={false}
				/>
				<Bar
					dataKey="codex"
					fill="var(--color-codex)"
					radius={4}
					isAnimationActive={false}
				/>
			</BarChart>
		),
	},
};

export const LegendWithoutIcons: Story = {
	args: {
		...ThemedColorsAndIcons.args,
		children: (
			<BarChart accessibilityLayer data={RUNS_BY_DAY}>
				<XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
				<ChartLegend content={<ChartLegendContent hideIcon />} />
				<Bar
					dataKey="claude"
					fill="var(--color-claude)"
					radius={4}
					isAnimationActive={false}
				/>
				<Bar
					dataKey="codex"
					fill="var(--color-codex)"
					radius={4}
					isAnimationActive={false}
				/>
			</BarChart>
		),
	},
};
