import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { ACP_OPTIONS, approval, UNBROKEN_PATH } from "../../fixtures";
import { OptionButtons } from "./OptionButtons";

const meta = {
	component: OptionButtons,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }} data-testid="frame">
				<Story />
			</div>
		),
	],
	args: { item: { ...approval(), options: ACP_OPTIONS }, onRespond: fn() },
} satisfies Meta<typeof OptionButtons>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const AgentKinds: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Allow once" }),
		);
		await expect(args.onRespond).toHaveBeenCalledWith("approval-1", {
			type: "option",
			optionId: "once",
		});
	},
};

export const KindsFromLabels: Story = {
	args: {
		item: {
			...approval(),
			options: [
				{ optionId: "yes", label: "Yes" },
				{ optionId: "yes-session", label: "Yes, for this session" },
				{ optionId: "no", label: "No" },
			],
		},
	},
};

export const NoNarrowGrant: Story = {
	args: {
		item: {
			...approval(),
			options: [
				{ optionId: "deny", label: "Deny", kind: "reject_always" },
				{ optionId: "always", label: "Always allow", kind: "allow_always" },
			],
		},
	},
};

export const SingleOption: Story = {
	args: {
		item: {
			...approval(),
			options: [{ optionId: "ok", label: "Continue" }],
		},
	},
};

export const ManyOptions: Story = {
	args: {
		item: {
			...approval(),
			options: [
				...ACP_OPTIONS,
				{ optionId: "never", label: "Never allow", kind: "reject_always" },
				{ optionId: "plan", label: "Switch to plan mode" },
				{ optionId: "edit", label: "Allow edits only" },
				{ optionId: "read", label: "Allow reads only" },
			],
		},
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const LongLabels: Story = {
	args: {
		item: {
			...approval(),
			options: [
				{
					optionId: "no",
					label: "No, and tell the agent what to do differently next time",
				},
				{
					optionId: "all",
					label: `Always allow edits in ${UNBROKEN_PATH}`,
					kind: "allow_always",
				},
			],
		},
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: LongLabels.args,
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
