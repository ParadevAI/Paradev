import type { Meta, StoryObj } from "@storybook/react-vite";
import { useForm } from "react-hook-form";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import {
	Form,
	FormControl,
	FormDescription,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "./form";
import { Input } from "./input";
import { Textarea } from "./textarea";

interface NewWorkspaceValues {
	name: string;
	branch: string;
	prompt: string;
}

interface NewWorkspaceFormProps {
	defaultValues?: Partial<NewWorkspaceValues>;
	disabled?: boolean;
	onSubmit: (values: NewWorkspaceValues) => void;
}

function NewWorkspaceForm({
	defaultValues,
	disabled,
	onSubmit,
}: NewWorkspaceFormProps) {
	const form = useForm<NewWorkspaceValues>({
		defaultValues: { name: "", branch: "", prompt: "", ...defaultValues },
		disabled,
	});

	return (
		<Form {...form}>
			<form
				noValidate
				className="grid gap-6"
				onSubmit={form.handleSubmit((values) => onSubmit(values))}
			>
				<FormField
					control={form.control}
					name="name"
					rules={{ required: "Enter a workspace name." }}
					render={({ field }) => (
						<FormItem>
							<FormLabel>Name</FormLabel>
							<FormControl>
								<Input placeholder="Fix terminal resize" {...field} />
							</FormControl>
							<FormMessage />
						</FormItem>
					)}
				/>
				<FormField
					control={form.control}
					name="branch"
					rules={{
						required: "Enter a branch name.",
						pattern: {
							value: /^\S+$/,
							message: "A branch name cannot contain spaces.",
						},
					}}
					render={({ field }) => (
						<FormItem>
							<FormLabel>Branch</FormLabel>
							<FormControl>
								<Input placeholder="fix/terminal-resize" {...field} />
							</FormControl>
							<FormDescription>
								The branch is created from main.
							</FormDescription>
							<FormMessage />
						</FormItem>
					)}
				/>
				<FormField
					control={form.control}
					name="prompt"
					render={({ field }) => (
						<FormItem>
							<FormLabel>First prompt</FormLabel>
							<FormControl>
								<Textarea
									placeholder="Tell the agent what to do"
									rows={3}
									{...field}
								/>
							</FormControl>
							<FormDescription>
								Optional. You can send it later.
							</FormDescription>
							<FormMessage />
						</FormItem>
					)}
				/>
				<Button
					type="submit"
					className="justify-self-start"
					disabled={disabled}
				>
					Create workspace
				</Button>
			</form>
		</Form>
	);
}

const meta = {
	title: "UI/Form",
	component: NewWorkspaceForm,
	args: { onSubmit: fn() },
	decorators: [
		(Story) => (
			<div className="w-[440px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof NewWorkspaceForm>;

export default meta;
type Story = StoryObj<typeof meta>;

const FILLED: NewWorkspaceValues = {
	name: "Fix terminal resize",
	branch: "fix/terminal-resize",
	prompt: "The terminal keeps its old width after the sidebar closes.",
};

export const Empty: Story = {};

export const Filled: Story = { args: { defaultValues: FILLED } };

export const Disabled: Story = {
	args: { defaultValues: FILLED, disabled: true },
};

export const RequiredErrors: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Create workspace" }),
		);
		await waitFor(() =>
			expect(canvas.getByText("Enter a workspace name.")).toBeVisible(),
		);
		await expect(canvas.getByText("Enter a branch name.")).toBeVisible();
		await expect(canvas.getByLabelText("Name")).toHaveAttribute(
			"aria-invalid",
			"true",
		);
		await expect(args.onSubmit).not.toHaveBeenCalled();
	},
};

export const PatternError: Story = {
	args: { defaultValues: { ...FILLED, branch: "fix terminal resize" } },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Create workspace" }),
		);
		await waitFor(() =>
			expect(
				canvas.getByText("A branch name cannot contain spaces."),
			).toBeVisible(),
		);
		await expect(args.onSubmit).not.toHaveBeenCalled();
	},
};

export const Submits: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByLabelText("Name"), FILLED.name);
		await userEvent.type(canvas.getByLabelText("Branch"), FILLED.branch);
		await userEvent.click(
			canvas.getByRole("button", { name: "Create workspace" }),
		);
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith({
				name: FILLED.name,
				branch: FILLED.branch,
				prompt: "",
			}),
		);
	},
};
