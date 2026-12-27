import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import { Toaster, toast } from "./sonner";

const meta = {
	title: "UI/Sonner",
	component: Toaster,
	args: { duration: Number.POSITIVE_INFINITY },
	parameters: { layout: "centered" },
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

function toastStory(
	label: string,
	visibleText: string,
	show: () => void,
	checkLayout?: (title: HTMLElement) => void,
): Story {
	return {
		render: (args, { globals }) => (
			<div className="bg-background p-8 text-foreground">
				<Button variant="outline" onClick={show}>
					{label}
				</Button>
				<Toaster
					{...args}
					theme={globals.theme === "light" ? "light" : "dark"}
				/>
			</div>
		),
		play: async ({ canvasElement }) => {
			toast.dismiss();
			await userEvent.click(
				within(canvasElement).getByRole("button", { name: label }),
			);
			const title = await within(document.body).findByText(visibleText);
			await waitFor(() => expect(title).toBeVisible());
			if (checkLayout) await waitFor(() => checkLayout(title));
		},
	};
}

export const Default: Story = toastStory(
	"Copy branch name",
	"Branch name copied",
	() => toast("Branch name copied"),
);

export const Success: Story = toastStory(
	"Create pull request",
	"Pull request #4821 created",
	() =>
		toast.success("Pull request #4821 created", {
			description: "fix(terminal): keep scroll position on resize",
		}),
);

export const ErrorWithDescription: Story = toastStory(
	"Push branch",
	"Could not push the branch",
	() =>
		toast.error("Could not push the branch", {
			description:
				"The remote has commits that are not in your workspace. Pull the changes, then push again.",
		}),
);

export const Warning: Story = toastStory(
	"Start agent",
	"Cloud usage is at 90% of the limit",
	() => toast.warning("Cloud usage is at 90% of the limit"),
);

export const Info: Story = toastStory(
	"Check for updates",
	"A new version is ready",
	() =>
		toast.info("A new version is ready", {
			description: "Restart the app to install it.",
		}),
);

export const Loading: Story = toastStory(
	"Create workspace",
	"Creating the workspace…",
	() => toast.loading("Creating the workspace…"),
);

const undoArchive = fn();

export const WithAction: Story = toastStory(
	"Archive workspace",
	"Workspace archived",
	() =>
		toast("Workspace archived", {
			description: "billing-page-redesign",
			action: { label: "Undo", onClick: undoArchive },
		}),
	(title) => {
		const undo = within(document.body).getByRole("button", { name: "Undo" });
		expect(undo.getBoundingClientRect().left).toBeGreaterThanOrEqual(
			title.getBoundingClientRect().right,
		);
	},
);

export const LongAction: Story = toastStory(
	"Reorder accounts",
	"New agents use your accounts in this order.",
	() =>
		toast.success("New agents use your accounts in this order.", {
			description: "Relaunch running agents to switch them.",
			action: { label: "Restart 4 running agents", onClick: fn() },
		}),
	(title) => {
		const body = within(document.body);
		const description = body.getByText(
			"Relaunch running agents to switch them.",
		);
		const restart = body.getByRole("button", {
			name: "Restart 4 running agents",
		});
		const button = restart.getBoundingClientRect();
		expect(button.top).toBeGreaterThan(
			description.getBoundingClientRect().bottom,
		);
		expect(button.width).toBeCloseTo(title.getBoundingClientRect().width, 0);
	},
);

export const LongDescriptionWithAction: Story = toastStory(
	"Switch branches",
	"Couldn't switch to #4821",
	() =>
		toast.error("Couldn't switch to #4821", {
			description: [
				"Your local changes to the following files would be overwritten by checkout:",
				...Array.from(
					{ length: 80 },
					(_, index) => `src/routes/project-${index}/index.ts`,
				),
			].join("\n"),
			action: { label: "View instead", onClick: fn() },
		}),
	() => {
		const body = within(document.body);
		const description = body.getByText(/Your local changes/);
		const action = body.getByRole("button", { name: "View instead" });
		expect(description.scrollHeight).toBeGreaterThan(description.clientHeight);
		expect(action.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			window.innerHeight,
		);
	},
);
