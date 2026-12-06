import type { Meta, StoryObj } from "@storybook/react-vite";
import { MeshGradient } from "./mesh-gradient";

const meta = {
	title: "Mesh gradient",
	component: MeshGradient,
	args: {
		colors: ["#1e3a8a", "#7c3aed", "#db2777", "#f59e0b"],
		className: "h-80 w-full",
	},
} satisfies Meta<typeof MeshGradient>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const CoolPalette: Story = {
	args: { colors: ["#0f172a", "#0e7490", "#22d3ee", "#a7f3d0"] },
};

export const Fast: Story = { args: { speed: 2e-5 } };

export const HeroBackground: Story = {
	render: (args) => (
		<div className="relative h-96 overflow-hidden bg-background text-white">
			<MeshGradient {...args} className="absolute inset-0" />
			<div className="relative flex h-full flex-col items-center justify-center gap-2 text-center">
				<h1 className="text-4xl font-semibold">Run ten agents at once</h1>
				<p className="text-lg text-white/80">
					Each agent works in its own workspace and opens a pull request.
				</p>
			</div>
		</div>
	),
};

export const RoundedCard: Story = {
	args: { className: "size-56 overflow-hidden rounded-2xl" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8">
				<Story />
			</div>
		),
	],
};
