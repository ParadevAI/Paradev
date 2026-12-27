import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileSearchIcon, GlobeIcon, ImageIcon, WrenchIcon } from "lucide-react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	ChainOfThought,
	ChainOfThoughtContent,
	ChainOfThoughtHeader,
	ChainOfThoughtImage,
	ChainOfThoughtSearchResult,
	ChainOfThoughtSearchResults,
	ChainOfThoughtStep,
} from "./chain-of-thought";

const FLAME_GRAPH = `data:image/svg+xml;utf8,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 160"><rect width="480" height="160" fill="#0f172a"/><rect x="8" y="120" width="464" height="28" fill="#f59e0b"/><rect x="8" y="88" width="300" height="28" fill="#fb923c"/><rect x="312" y="88" width="120" height="28" fill="#fdba74"/><rect x="8" y="56" width="210" height="28" fill="#f97316"/><rect x="222" y="56" width="60" height="28" fill="#fed7aa"/><rect x="8" y="24" width="150" height="28" fill="#ea580c"/></svg>',
)}`;

const meta = {
	title: "AI Elements/ChainOfThought",
	component: ChainOfThought,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ChainOfThought>;

export default meta;
type Story = StoryObj<typeof meta>;

const steps = (
	<>
		<ChainOfThoughtStep
			description="Read apps/desktop/src/renderer/stores/tabs.ts and its two callers."
			icon={FileSearchIcon}
			label="Find where the tab order is persisted"
		/>
		<ChainOfThoughtStep
			description="The store writes on every drag event, about 60 times a second."
			icon={WrenchIcon}
			label="Reproduce the slow drag"
		/>
		<ChainOfThoughtStep
			icon={WrenchIcon}
			label="Debounce the write and keep the in-memory order immediate"
			status="active"
		/>
		<ChainOfThoughtStep label="Run the drag-and-drop tests" status="pending" />
	</>
);

export const Collapsed: Story = {
	render: (args) => (
		<ChainOfThought {...args}>
			<ChainOfThoughtHeader />
			<ChainOfThoughtContent>{steps}</ChainOfThoughtContent>
		</ChainOfThought>
	),
};

export const Open: Story = {
	...Collapsed,
	args: { defaultOpen: true },
};

export const OpenedByClick: Story = {
	...Collapsed,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button"));
		await waitFor(() =>
			expect(canvas.getByText("Reproduce the slow drag")).toBeVisible(),
		);
	},
};

export const CustomHeader: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<ChainOfThought {...args}>
			<ChainOfThoughtHeader>Planned the fix in 4 steps</ChainOfThoughtHeader>
			<ChainOfThoughtContent>
				<ChainOfThoughtStep label="Find where the tab order is persisted" />
				<ChainOfThoughtStep label="Reproduce the slow drag" />
				<ChainOfThoughtStep label="Debounce the write" />
				<ChainOfThoughtStep label="Run the drag-and-drop tests" />
			</ChainOfThoughtContent>
		</ChainOfThought>
	),
};

export const WithSearchResults: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<ChainOfThought {...args}>
			<ChainOfThoughtHeader />
			<ChainOfThoughtContent>
				<ChainOfThoughtStep
					icon={GlobeIcon}
					label="Search for how dnd-kit reports the drop position"
				>
					<ChainOfThoughtSearchResults>
						<ChainOfThoughtSearchResult>
							docs.dndkit.com
						</ChainOfThoughtSearchResult>
						<ChainOfThoughtSearchResult>github.com</ChainOfThoughtSearchResult>
						<ChainOfThoughtSearchResult>
							stackoverflow.com
						</ChainOfThoughtSearchResult>
					</ChainOfThoughtSearchResults>
				</ChainOfThoughtStep>
				<ChainOfThoughtStep
					description="onDragEnd gives the final index, so the store needs one write."
					label="Compare with the current handler"
					status="active"
				/>
			</ChainOfThoughtContent>
		</ChainOfThought>
	),
};

export const WithImage: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<ChainOfThought {...args}>
			<ChainOfThoughtHeader />
			<ChainOfThoughtContent>
				<ChainOfThoughtStep
					icon={ImageIcon}
					label="Inspect the CPU profile of a tab drag"
				>
					<ChainOfThoughtImage caption="Most of the frame is spent in persistTabOrder.">
						<img
							alt="Flame graph of a tab drag"
							className="max-h-full rounded"
							src={FLAME_GRAPH}
						/>
					</ChainOfThoughtImage>
				</ChainOfThoughtStep>
			</ChainOfThoughtContent>
		</ChainOfThought>
	),
};
