import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "../ui/button";
import {
	Plan,
	PlanAction,
	PlanContent,
	PlanDescription,
	PlanFooter,
	PlanHeader,
	PlanTitle,
	PlanTrigger,
} from "./plan";

const FIRST_STEP =
	"Add archived_at to the workspaces table and generate the migration.";

const STEPS = [
	FIRST_STEP,
	"Return archived workspaces from workspace.list only when includeArchived is set.",
	"Add Archive and Restore to the workspace context menu.",
	"Show archived workspaces in a collapsed sidebar group.",
	"Cover archive and restore in the workspace router tests.",
];

const meta = {
	title: "AI Elements/Plan",
	component: Plan,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
	render: (args) => (
		<Plan {...args}>
			<PlanHeader>
				<div className="space-y-1.5">
					<PlanTitle>Archive workspaces instead of deleting them</PlanTitle>
					<PlanDescription>
						Five steps across the database, the API and the desktop sidebar. No
						change to released clients.
					</PlanDescription>
				</div>
				<PlanAction>
					<PlanTrigger />
				</PlanAction>
			</PlanHeader>
			<PlanContent>
				<ol className="list-decimal space-y-2 pl-5">
					{STEPS.map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
			</PlanContent>
		</Plan>
	),
} satisfies Meta<typeof Plan>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Open: Story = {
	args: { defaultOpen: true },
};

export const OpenedByClick: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Toggle plan" }));
		await waitFor(() => expect(canvas.getByText(FIRST_STEP)).toBeVisible());
	},
};

export const Streaming: Story = {
	args: { isStreaming: true, defaultOpen: true },
	render: (args) => (
		<Plan {...args}>
			<PlanHeader>
				<div className="space-y-1.5">
					<PlanTitle>Archive workspaces instead of deleting them</PlanTitle>
					<PlanDescription>
						Five steps across the database, the API and
					</PlanDescription>
				</div>
				<PlanAction>
					<PlanTrigger />
				</PlanAction>
			</PlanHeader>
			<PlanContent>
				<ol className="list-decimal space-y-2 pl-5">
					{STEPS.slice(0, 2).map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
			</PlanContent>
		</Plan>
	),
};

export const WithFooterActions: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Plan {...args}>
			<PlanHeader>
				<div className="space-y-1.5">
					<PlanTitle>Archive workspaces instead of deleting them</PlanTitle>
					<PlanDescription>
						Five steps across the database, the API and the desktop sidebar.
					</PlanDescription>
				</div>
				<PlanAction>
					<PlanTrigger />
				</PlanAction>
			</PlanHeader>
			<PlanContent>
				<ol className="list-decimal space-y-2 pl-5">
					{STEPS.map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
			</PlanContent>
			<PlanFooter className="justify-end gap-2">
				<Button onClick={fn()} size="sm" variant="outline">
					Revise plan
				</Button>
				<Button onClick={fn()} size="sm">
					Build
				</Button>
			</PlanFooter>
		</Plan>
	),
};

export const TitleOnly: Story = {
	render: (args) => (
		<Plan {...args}>
			<PlanHeader>
				<PlanTitle>Rename the archive button</PlanTitle>
			</PlanHeader>
		</Plan>
	),
};
