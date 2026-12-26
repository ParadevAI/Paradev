import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContextType } from "react";
import type { RouterMember } from "renderer/hooks/host-service/useHostAgentRouter";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import {
	StoryQueryClientProvider,
	type StoryQueryEntry,
} from "renderer/lib/storybook/StoryQueryClientProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, userEvent, within } from "storybook/test";
import { AgentUsageSettings } from "./AgentUsageSettings";
import {
	JONAS,
	LONG_MEMBER,
	LONG_NAME,
	MANY_MEMBERS,
	MAYA,
	PRIYA,
} from "./fixtures";

const NO_LOCAL_HOST = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: null,
	activeOrganizationName: null,
	hostServiceStatus: "stopped",
	waitForHostReady: async () => null,
} satisfies ContextType<typeof LocalHostServiceContext>;

const MEMBERS_KEY = ["host-agent-router", "org-members", null, 30];

const membersAnswer = (members: RouterMember[]): StoryQueryEntry[] => [
	{ queryKey: MEMBERS_KEY, data: { linked: true, days: 30, members } },
];

const meta = {
	component: AgentUsageSettings,
	decorators: [
		(Story, { parameters }) => (
			<StoryQueryClientProvider
				entries={(parameters.queries as StoryQueryEntry[] | undefined) ?? []}
			>
				<LocalHostServiceContext.Provider value={NO_LOCAL_HOST}>
					<div
						data-testid="frame"
						style={{ width: parameters.paneWidth ?? 960 }}
					>
						<Story />
					</div>
				</LocalHostServiceContext.Provider>
			</StoryQueryClientProvider>
		),
	],
} satisfies Meta<typeof AgentUsageSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

const frameOf = (canvasElement: HTMLElement) =>
	within(canvasElement).getByTestId("frame");

const insight = (canvasElement: HTMLElement, label: string) =>
	within(canvasElement).getByText(label).previousElementSibling?.textContent;

export const Typical: Story = {
	parameters: { queries: membersAnswer([MAYA, JONAS, PRIYA]) },
	play: async ({ canvasElement }) => {
		await expect(
			insight(canvasElement, "of calls on people's own accounts"),
		).toBe("70%");
		await expect(insight(canvasElement, "need attention")).toBe("2");
		await expect(
			within(canvasElement).getByText("Jonas Berg, priya@northwind.dev"),
		).toBeVisible();
		expectSoundLayout(frameOf(canvasElement));
	},
};

export const NarrowMemberList: Story = {
	parameters: { queries: membersAnswer([MAYA, JONAS, PRIYA]), paneWidth: 480 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const [heading] = canvas.getAllByText("Requests");
		if (!heading) throw new Error("Missing requests header");
		const requests = canvas.getByText("4.1K");
		expectSoundLayout(frameOf(canvasElement));
		heading.scrollIntoView({ inline: "end" });
		await expect(heading.getBoundingClientRect().right).toBeCloseTo(
			requests.getBoundingClientRect().right,
			0,
		);
		await expect(heading.getBoundingClientRect().right).toBeLessThanOrEqual(
			frameOf(canvasElement).getBoundingClientRect().right,
		);
	},
};

export const MemberOpen: Story = {
	parameters: { queries: membersAnswer([MAYA, JONAS, PRIYA]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /Jonas Berg/ }));
		await expect(canvas.getByText("Weekly 100%")).toBeVisible();
		await expect(canvas.getAllByText("At limit")).toHaveLength(2);
		expectSoundLayout(frameOf(canvasElement));
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Loading…")).toBeVisible();
	},
};

export const LoadFailed: Story = {
	parameters: {
		queries: [
			{
				queryKey: MEMBERS_KEY,
				error: new Error("Only owners and admins can see agent usage."),
			},
		],
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Only owners and admins can see agent usage.",
			),
		).toBeVisible();
	},
};

export const NoMembers: Story = {
	parameters: { queries: membersAnswer([]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"No one has added an agent account or made an agent call yet.",
			),
		).toBeVisible();
		await expect(
			insight(canvasElement, "of calls on people's own accounts"),
		).toBe("—");
	},
};

export const ManyMembers: Story = {
	parameters: { queries: membersAnswer(MANY_MEMBERS) },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getAllByRole("listitem")).toHaveLength(
			24,
		);
		await expect(insight(canvasElement, "people have their own accounts")).toBe(
			"24 of 24",
		);
	},
};

export const LongNames: Story = {
	parameters: { queries: membersAnswer([LONG_MEMBER, MAYA]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(insight(canvasElement, "estimated cost")).toBe("$48,522.90");
		const blocked = canvas.getByText("need attention").nextElementSibling;
		await expect(blocked).toHaveTextContent(LONG_NAME);
		expectSoundLayout(frameOf(canvasElement));
	},
};
