import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "./accordion";

const SECTIONS = [
	{
		value: "setup",
		title: "Setup script",
		body: "Runs once when a workspace is created. Use it to install dependencies and copy environment files, for example `bun install && cp ../.env .env`.",
	},
	{
		value: "agents",
		title: "Default agent",
		body: "New workspaces in this project start Claude Code with the prompt you give. You can change the agent for one workspace when you create it.",
	},
	{
		value: "pull-requests",
		title: "Pull requests",
		body: "The agent opens a draft pull request against main when its checks pass. Reviews and merges stay with you.",
	},
];

function Sections({ disabledValue }: { disabledValue?: string }) {
	return SECTIONS.map((section) => (
		<AccordionItem
			key={section.value}
			value={section.value}
			disabled={section.value === disabledValue}
		>
			<AccordionTrigger>{section.title}</AccordionTrigger>
			<AccordionContent>{section.body}</AccordionContent>
		</AccordionItem>
	));
}

const meta = {
	title: "UI/Accordion",
	component: Accordion,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="w-[28rem]">
					<Story />
				</div>
			</div>
		),
	],
	args: { type: "single", collapsible: true, children: <Sections /> },
} satisfies Meta<typeof Accordion>;

export default meta;
type Story = StoryObj<typeof Accordion>;

export const AllClosed: Story = {};

export const SingleOpen: Story = {
	args: { defaultValue: "setup" },
};

export const MultipleOpen: Story = {
	args: { type: "multiple", defaultValue: ["setup", "pull-requests"] },
};

export const DisabledItem: Story = {
	args: {
		defaultValue: "setup",
		children: <Sections disabledValue="agents" />,
	},
};

export const LongTitle: Story = {
	args: {
		defaultValue: "long",
		children: (
			<AccordionItem value="long">
				<AccordionTrigger>
					Why did the agent in fix-terminal-scroll-position-after-resize stop
					before it opened a pull request?
				</AccordionTrigger>
				<AccordionContent className="text-muted-foreground">
					The typecheck step failed twice in a row. The agent stops after two
					failed attempts and waits for you.
				</AccordionContent>
			</AccordionItem>
		),
	},
};

export const SwitchesItem: Story = {
	args: { defaultValue: "setup" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const setup = canvas.getByRole("button", { name: "Setup script" });
		const agent = canvas.getByRole("button", { name: "Default agent" });
		await userEvent.click(agent);
		await waitFor(() => {
			expect(agent).toHaveAttribute("aria-expanded", "true");
			expect(setup).toHaveAttribute("aria-expanded", "false");
		});
	},
};
