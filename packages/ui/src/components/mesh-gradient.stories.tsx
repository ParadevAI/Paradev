import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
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

const draws = { count: 0 };

const countDraws = () => {
	const prototypes = [
		WebGLRenderingContext.prototype,
		WebGL2RenderingContext.prototype,
	];
	const originals = prototypes.map((proto) => proto.drawElements);
	for (const proto of prototypes) {
		const draw = proto.drawElements;
		proto.drawElements = function (...args) {
			draws.count++;
			return draw.apply(this, args);
		};
	}
	draws.count = 0;
	return () =>
		prototypes.forEach((proto, index) => {
			proto.drawElements = originals[index] as typeof proto.drawElements;
		});
};

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const drawsOverFrames = async (frames: number) => {
	const start = draws.count;
	for (let frame = 0; frame < frames; frame++) await nextFrame();
	return draws.count - start;
};

const reduceMotion = () => {
	const restoreDraws = countDraws();
	const real = window.matchMedia;
	window.matchMedia = (query: string) =>
		query === "(prefers-reduced-motion: reduce)"
			? ({
					matches: true,
					media: query,
					addEventListener: () => {},
					removeEventListener: () => {},
				} as unknown as MediaQueryList)
			: real.call(window, query);
	return () => {
		window.matchMedia = real;
		restoreDraws();
	};
};

export const ReducedMotion: Story = {
	beforeEach: reduceMotion,
	play: async () => {
		await waitFor(() => expect(draws.count).toBeGreaterThan(0));
		await expect(await drawsOverFrames(10)).toBe(0);
	},
};

export const ReducedMotionResize: Story = {
	beforeEach: reduceMotion,
	play: async () => {
		await waitFor(() => expect(draws.count).toBeGreaterThan(0));
		const before = draws.count;
		window.dispatchEvent(new Event("resize"));
		await expect(draws.count).toBe(before + 1);
		await expect(await drawsOverFrames(10)).toBe(0);
	},
};

export const OffScreen: Story = {
	beforeEach: countDraws,
	decorators: [
		(Story) => (
			<div>
				<div className="h-[200vh]" />
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await waitFor(async () => expect(await drawsOverFrames(10)).toBe(0));
		canvasElement.querySelector("canvas")?.scrollIntoView();
		await waitFor(async () =>
			expect(await drawsOverFrames(10)).toBeGreaterThan(0),
		);
	},
};
