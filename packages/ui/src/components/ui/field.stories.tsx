import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSeparator,
	FieldSet,
	FieldTitle,
} from "./field";
import { Input } from "./input";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import { Switch } from "./switch";
import { Textarea } from "./textarea";

const meta = {
	title: "UI/Field",
	component: Field,
	decorators: [
		(Story) => (
			<div className="w-[480px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Vertical: Story = {
	render: (args) => (
		<Field {...args}>
			<FieldLabel htmlFor="field-branch">Base branch</FieldLabel>
			<Input id="field-branch" defaultValue="main" />
			<FieldDescription>
				New workspaces start from this branch.{" "}
				<a href="#branches">Learn about branches</a>
			</FieldDescription>
		</Field>
	),
};

export const Horizontal: Story = {
	args: { orientation: "horizontal" },
	render: (args) => (
		<Field {...args}>
			<FieldContent>
				<FieldLabel htmlFor="field-auto-pr">Open pull requests</FieldLabel>
				<FieldDescription>
					Open a draft pull request when an agent finishes a task.
				</FieldDescription>
			</FieldContent>
			<Switch id="field-auto-pr" defaultChecked />
		</Field>
	),
};

export const Responsive: Story = {
	render: () => (
		<div className="grid gap-8">
			{["w-full", "w-64"].map((width) => (
				<FieldGroup key={width} className={width}>
					<Field orientation="responsive">
						<FieldContent>
							<FieldLabel htmlFor={`field-setup-${width}`}>
								Setup script
							</FieldLabel>
							<FieldDescription>Runs in each new workspace.</FieldDescription>
						</FieldContent>
						<Input id={`field-setup-${width}`} defaultValue="bun install" />
					</Field>
				</FieldGroup>
			))}
		</div>
	),
};

export const Invalid: Story = {
	args: { "data-invalid": true } as Story["args"],
	render: (args) => (
		<Field {...args}>
			<FieldLabel htmlFor="field-invalid-branch">Branch name</FieldLabel>
			<Input
				id="field-invalid-branch"
				defaultValue="fix terminal resize"
				aria-invalid
			/>
			<FieldError>A branch name cannot contain spaces.</FieldError>
		</Field>
	),
};

export const ErrorList: Story = {
	args: { "data-invalid": true } as Story["args"],
	render: (args) => (
		<Field {...args}>
			<FieldLabel htmlFor="field-api-key">API key</FieldLabel>
			<Input id="field-api-key" defaultValue="sk_test" aria-invalid />
			<FieldError
				errors={[
					{ message: "The key must start with sk_live_." },
					{ message: "The key must have 32 characters or more." },
					{ message: "The key must start with sk_live_." },
					undefined,
				]}
			/>
		</Field>
	),
};

export const Disabled: Story = {
	args: { "data-disabled": true } as Story["args"],
	render: (args) => (
		<Field {...args}>
			<FieldLabel htmlFor="field-remote">Remote</FieldLabel>
			<Input id="field-remote" defaultValue="origin" disabled />
			<FieldDescription>
				Only an organization admin can change the remote.
			</FieldDescription>
		</Field>
	),
};

export const ChoiceCards: Story = {
	render: () => (
		<FieldSet>
			<FieldLegend variant="label">Where the workspace runs</FieldLegend>
			<FieldDescription>You can move a workspace later.</FieldDescription>
			<RadioGroup defaultValue="local">
				<FieldLabel htmlFor="field-run-local">
					<Field orientation="horizontal">
						<FieldContent>
							<FieldTitle id="field-run-local-title">This machine</FieldTitle>
							<FieldDescription id="field-run-local-description">
								A git worktree next to your checkout.
							</FieldDescription>
						</FieldContent>
						<RadioGroupItem
							value="local"
							id="field-run-local"
							aria-labelledby="field-run-local-title"
							aria-describedby="field-run-local-description"
						/>
					</Field>
				</FieldLabel>
				<FieldLabel htmlFor="field-run-cloud">
					<Field orientation="horizontal">
						<FieldContent>
							<FieldTitle id="field-run-cloud-title">Cloud</FieldTitle>
							<FieldDescription id="field-run-cloud-description">
								A sandbox that keeps running when your laptop sleeps.
							</FieldDescription>
						</FieldContent>
						<RadioGroupItem
							value="cloud"
							id="field-run-cloud"
							aria-labelledby="field-run-cloud-title"
							aria-describedby="field-run-cloud-description"
						/>
					</Field>
				</FieldLabel>
			</RadioGroup>
		</FieldSet>
	),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("radio", { name: "Cloud" }),
		).toHaveAccessibleDescription(
			"A sandbox that keeps running when your laptop sleeps.",
		);
	},
};

export const ComposedForm: Story = {
	render: () => (
		<form>
			<FieldGroup>
				<FieldSet>
					<FieldLegend>Project settings</FieldLegend>
					<FieldDescription>
						These settings apply to every workspace of paradev.
					</FieldDescription>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="field-form-name">Project name</FieldLabel>
							<Input id="field-form-name" defaultValue="paradev" />
						</Field>
						<Field>
							<FieldLabel htmlFor="field-form-setup">Setup script</FieldLabel>
							<Textarea
								id="field-form-setup"
								defaultValue={"bun install\nbun run db:migrate"}
							/>
							<FieldDescription>
								Runs one time after a workspace is created.
							</FieldDescription>
						</Field>
					</FieldGroup>
				</FieldSet>
				<FieldSeparator>Agents</FieldSeparator>
				<FieldSet>
					<FieldLegend variant="label">Allowed without asking</FieldLegend>
					<FieldGroup data-slot="checkbox-group">
						<Field orientation="horizontal">
							<Checkbox id="field-form-edit" defaultChecked />
							<FieldLabel htmlFor="field-form-edit" className="font-normal">
								Edit files in the workspace
							</FieldLabel>
						</Field>
						<Field orientation="horizontal">
							<Checkbox id="field-form-push" />
							<FieldLabel htmlFor="field-form-push" className="font-normal">
								Push to the remote
							</FieldLabel>
						</Field>
					</FieldGroup>
				</FieldSet>
				<FieldSeparator />
				<Field orientation="horizontal">
					<Button type="button">Save changes</Button>
					<Button type="button" variant="outline">
						Cancel
					</Button>
				</Field>
			</FieldGroup>
		</form>
	),
};
