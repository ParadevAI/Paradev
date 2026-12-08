import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { StoryWorkspaceTrpcProvider } from "../../../Transcript/fixtureProviders";
import { freezeNow, OPEN_PR, PR_URL, STRESS_PR } from "../../fixtures";
import { HostGithubWorkItemHoverCard } from "./HostGithubWorkItemHoverCard";

const getWorkItem = fn((_input: unknown) => OPEN_PR);

const meta = {
	component: HostGithubWorkItemHoverCard,
	beforeEach: () => {
		getWorkItem.mockClear();
		return freezeNow();
	},
	decorators: [
		(Story) => (
			<StoryWorkspaceTrpcProvider
				answers={{ "github.getWorkItem": (input) => getWorkItem(input) }}
			>
				<div className="pt-64">
					<Story />
				</div>
			</StoryWorkspaceTrpcProvider>
		),
	],
	args: {
		link: { kind: "pr", owner: "acme", repo: "web", number: 4821 },
		url: PR_URL,
		children: (
			<a className="text-primary text-sm underline" href={PR_URL}>
				acme/web#4821
			</a>
		),
	},
} satisfies Meta<typeof HostGithubWorkItemHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is asked until the pointer arrives; then the host gets the link's parts. */
export const AsksOnHover: Story = {
	play: async ({ canvasElement }) => {
		await expect(getWorkItem).not.toHaveBeenCalled();
		await userEvent.hover(within(canvasElement).getByRole("link"));
		await waitFor(() =>
			expect(getWorkItem).toHaveBeenCalledWith({
				owner: "acme",
				repo: "web",
				kind: "pr",
				number: 4821,
			}),
		);
		const title = await within(document.body).findByText(OPEN_PR.title);
		await waitFor(() => expect(title).toBeVisible());
	},
};

export const NarrowWindow: Story = {
	decorators: [
		(Story) => (
			<StoryWorkspaceTrpcProvider
				answers={{ "github.getWorkItem": () => STRESS_PR }}
			>
				<div className="w-[320px] pt-64">
					<Story />
				</div>
			</StoryWorkspaceTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("link"));
		const title = await within(document.body).findByText(STRESS_PR.title);
		await waitFor(() => expect(title).toBeVisible());
	},
};
