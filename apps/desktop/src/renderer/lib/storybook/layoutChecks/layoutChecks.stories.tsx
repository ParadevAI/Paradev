import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { expect } from "storybook/test";
import { findLayoutProblems } from "./layoutChecks";

function Fixture({ children }: { children: ReactNode }) {
	return (
		<div data-fixture="" className="w-80 border border-border p-2">
			{children}
		</div>
	);
}

const meta = {
	component: Fixture,
	parameters: {
		layoutChecks: { skip: "Fixtures for the layout check itself" },
	},
} satisfies Meta<typeof Fixture>;

export default meta;
type Story = StoryObj<typeof meta>;

function problemsIn(canvasElement: HTMLElement, wide = false) {
	const fixture = canvasElement.querySelector("[data-fixture]");
	if (!fixture) throw new Error("no fixture");
	return findLayoutProblems(fixture, { wide }).map(
		(problem) => `${problem.check}: ${problem.element}`,
	);
}

export const ShortLabelThatFits: Story = {
	args: {
		children: (
			<div className="flex gap-2 text-xs">
				<span className="w-14 shrink-0">1 of 4</span>
				<span className="w-14 shrink-0 whitespace-nowrap">3 of 12</span>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([]);
	},
};

export const WrappedAndCutOffLabels: Story = {
	args: {
		children: (
			<div className="flex gap-2 text-xs">
				<span className="w-10 shrink-0">Up to five seats</span>
				<span className="w-10 shrink-0 truncate">
					Migrate the billing tables
				</span>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([
			"squeezed-text: Up to five seats",
			"squeezed-text: Migrate the billing tables",
		]);
	},
};

export const ScreenReaderLabel: Story = {
	args: {
		children: (
			<button type="button" className="relative size-6">
				<span aria-hidden="true">+</span>
				<span className="sr-only">Comment on this page</span>
			</button>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([]);
	},
};

export const WideOnPurpose: Story = {
	args: { children: <div className="h-6 w-[3000px]">Wide table</div> },
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement, true)).toEqual([]);
		await expect(problemsIn(canvasElement)).toEqual([
			'inside-box: div "Wide table"',
		]);
	},
};

export const PlacedOutsideOnPurpose: Story = {
	args: {
		children: (
			<div className="flex gap-4">
				<span className="relative inline-flex size-4">
					<span className="size-4">I</span>
					<span className="absolute -top-1 -right-2 w-4">3</span>
				</span>
				<div className="fixed right-4 bottom-4 w-64">Branch name copied</div>
				<nav className="fixed top-0 -left-64 h-full w-60">
					Off-canvas sidebar
				</nav>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([]);
	},
};

export const NegativeMarginBleed: Story = {
	args: {
		children: (
			<div className="w-40">
				<div className="-mx-1 rounded-md px-1">Hover background</div>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([]);
	},
};

export const MaskedOrMoving: Story = {
	args: {
		children: (
			<div className="relative w-40">
				<span className="block w-20 [mask-image:linear-gradient(#000,#000)]">
					<span className="block w-20 translate-x-40">Shimmer</span>
				</span>
				<div className="absolute -top-12 h-12 animate-bounce">Moving</div>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([]);
	},
};

export const ToastOnItsWayIn: Story = {
	args: {
		children: (
			<div className="w-10 translate-y-96 opacity-0">Toast on its way in</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([]);
	},
};

export const PushedOffTheCard: Story = {
	args: {
		children: (
			<div className="flex w-40 gap-2">
				<button type="button" className="w-32 shrink-0">
					Allow
				</button>
				<button type="button" className="w-32 shrink-0">
					Deny
				</button>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([
			'inside-box: div "AllowDeny"',
		]);
	},
};

export const ScaledCardPushedOff: Story = {
	args: {
		children: (
			<div className="flex w-40 origin-top-left scale-50 gap-2">
				<button type="button" className="w-32 shrink-0">
					Allow
				</button>
				<button type="button" className="w-32 shrink-0">
					Deny
				</button>
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([
			'inside-box: div "AllowDeny"',
		]);
	},
};

export const LongNameOverflows: Story = {
	args: {
		children: (
			<p className="w-40">
				Left alone: packages/host-service/src/terminal/session-manager.ts
			</p>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(problemsIn(canvasElement)).toEqual([
			'inside-box: p "Left alone: packages/host-service/src/te"',
		]);
	},
};
