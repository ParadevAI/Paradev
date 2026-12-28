import type { Meta, StoryObj } from "@storybook/react-vite";
import { PromptInput } from "@superset/chat-ui/PromptInput";
import { expect, fn, within } from "storybook/test";
import { CloudShortcutPill } from "../CloudShortcutPill";
import { WorkspaceComposerLayout } from "./WorkspaceComposerLayout";

const meta = {
	component: WorkspaceComposerLayout,
	args: {
		action: (
			<CloudShortcutPill locked={false} onSelect={fn()} onDismiss={fn()} />
		),
		children: (
			<PromptInput
				layout="inline"
				mentionProviders={[]}
				commands={[]}
				placeholder="Do anything in Paradev"
				onSubmit={fn()}
			/>
		),
	},
	decorators: [
		(Story, { parameters }) => (
			<main
				className="mx-auto overflow-auto bg-background [container-type:size]"
				style={{
					width: parameters.paneWidth ?? "100%",
					height: parameters.paneHeight ?? "100vh",
				}}
			>
				<Story />
			</main>
		),
	],
} satisfies Meta<typeof WorkspaceComposerLayout>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LocalDraft: Story = {
	args: {
		children: (
			<PromptInput
				layout="inline"
				mentionProviders={[]}
				commands={[]}
				onSubmit={fn()}
				draft={{
					segments: [
						{
							type: "text",
							text: "Investigate the failing CI checks and report the likely cause.",
						},
					],
					attachments: [],
				}}
			/>
		),
	},
};

export const NoShortcut: Story = { args: { action: null } };

export const MinimumWindow: Story = {
	parameters: { paneWidth: 400, paneHeight: 400 },
	args: {
		action: <CloudShortcutPill locked onSelect={fn()} onDismiss={fn()} />,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const pane = canvas.getByRole("main");
		const action = canvas.getByRole("button", { name: "Run in Cloud Pro" });
		const prompt = canvas.getByRole("textbox");
		await expect(action.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			prompt.getBoundingClientRect().top,
		);
		await expect(pane.scrollHeight).toBeLessThanOrEqual(pane.clientHeight);
		await expect(pane.scrollWidth).toBeLessThanOrEqual(pane.clientWidth);
	},
};
