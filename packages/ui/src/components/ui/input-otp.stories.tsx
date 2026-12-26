import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	InputOTP,
	InputOTPGroup,
	InputOTPSeparator,
	InputOTPSlot,
} from "./input-otp";

interface VerificationCodeProps {
	defaultValue?: string;
	disabled?: boolean;
	invalid?: boolean;
	separator?: boolean;
	onComplete: (code: string) => void;
}

const SLOTS = [0, 1, 2, 3, 4, 5];

function VerificationCode({
	invalid = false,
	separator = false,
	...props
}: VerificationCodeProps) {
	const slots = (indexes: number[]) => (
		<InputOTPGroup>
			{indexes.map((index) => (
				<InputOTPSlot key={index} index={index} aria-invalid={invalid} />
			))}
		</InputOTPGroup>
	);

	return (
		<InputOTP
			maxLength={6}
			aria-label="Verification code"
			aria-invalid={invalid}
			{...props}
		>
			{separator ? (
				<>
					{slots(SLOTS.slice(0, 3))}
					<InputOTPSeparator />
					{slots(SLOTS.slice(3))}
				</>
			) : (
				slots(SLOTS)
			)}
		</InputOTP>
	);
}

const meta = {
	title: "UI/InputOTP",
	component: VerificationCode,
	args: { onComplete: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof VerificationCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Filled: Story = { args: { defaultValue: "482913" } };

export const PartlyFilled: Story = { args: { defaultValue: "482" } };

export const WithSeparator: Story = {
	args: { defaultValue: "482913", separator: true },
};

export const Invalid: Story = {
	args: { defaultValue: "482910", invalid: true },
};

export const Disabled: Story = {
	args: { defaultValue: "482913", disabled: true },
};

export const Typing: Story = {
	play: async ({ canvasElement, args }) => {
		const input = within(canvasElement).getByRole("textbox");
		await userEvent.click(input);
		await userEvent.keyboard("482913");
		await expect(input).toHaveValue("482913");
		await expect(args.onComplete).toHaveBeenCalledWith("482913");
	},
};
