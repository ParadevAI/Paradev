import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import type { UseHostWorkspacesResult } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	type ChatScript,
	emptyChat,
	STORY_WORKSPACE_ID,
	shortChat,
	stressChat,
} from "../Transcript/fixtures";
import { layoutProblems } from "../Transcript/layoutChecks";
import { ChatPreviewHoverCard } from "./ChatPreviewHoverCard";
import { previewMessages } from "./utils/previewMessages";

const HOST_URL = "http://host.invalid";
const MACHINE_ID = "story-machine";
const SESSION_ID = "story-linked-chat";

type HostState = "ready" | "unknown-workspace" | "loading";

/**
 * The host is this machine, and the preview is already in the query cache,
 * so the card shows it without asking the host. Nothing reaches the network.
 */
function StoryHost({
	children,
	chat,
	title,
	state,
}: {
	children: ReactNode;
	chat: ChatScript | null;
	title: string | null;
	state: HostState;
}) {
	const [queryClient] = useState(() => {
		const client = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		client.setQueryData(["relay-endpoint"], {
			url: "wss://relay.example.test",
		});
		client.setQueryDefaults(["relay-endpoint"], {
			staleTime: Number.POSITIVE_INFINITY,
		});
		if (chat)
			client.setQueryData(
				["chat-reference-preview", HOST_URL, STORY_WORKSPACE_ID, SESSION_ID],
				{ title, messages: previewMessages(chat.envelopes()) },
			);
		return client;
	});
	const workspaces = {
		workspaces:
			state === "ready"
				? [
						{
							id: STORY_WORKSPACE_ID,
							hostId: MACHINE_ID,
							organizationId: "story-organization",
						},
					]
				: [],
		isReady: state !== "loading",
		hostsSettled: state !== "loading",
		cache: {},
	} as unknown as UseHostWorkspacesResult;
	return (
		<QueryClientProvider client={queryClient}>
			<LocalHostServiceContext.Provider
				value={{
					machineId: MACHINE_ID,
					activeHostUrl: HOST_URL,
					activeOrganizationId: "story-organization",
					activeOrganizationName: "Acme",
					hostServiceStatus: "running",
					waitForHostReady: async () => HOST_URL,
				}}
			>
				<HostWorkspacesContext.Provider value={workspaces}>
					<p className="pt-72 text-sm">
						This follows up on {children}, where we picked the tokens.
					</p>
				</HostWorkspacesContext.Provider>
			</LocalHostServiceContext.Provider>
		</QueryClientProvider>
	);
}

function host(
	chat: ChatScript | null,
	{
		title = "Settings page dark mode" as string | null,
		state = "ready" as HostState,
	} = {},
) {
	return (Story: () => React.JSX.Element) => (
		<StoryHost chat={chat} state={state} title={title}>
			<Story />
		</StoryHost>
	);
}

const meta = {
	component: ChatPreviewHoverCard,
	decorators: [host(shortChat())],
	args: {
		sessionId: SESSION_ID,
		workspaceId: STORY_WORKSPACE_ID,
		children: (
			<a className="text-primary underline" href={`#chat-${SESSION_ID}`}>
				the dark mode chat
			</a>
		),
	},
} satisfies Meta<typeof ChatPreviewHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

async function hoverLink(canvasElement: HTMLElement) {
	await userEvent.hover(within(canvasElement).getByRole("link"));
	return within(document.body);
}

export const Ready: Story = {
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		const title = await body.findByText("Settings page dark mode");
		await waitFor(() => expect(title).toBeVisible());
	},
};

export const Untitled: Story = {
	decorators: [host(shortChat(), { title: null })],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() => expect(body.getByText("Chat")).toBeVisible());
	},
};

export const EmptyChat: Story = {
	decorators: [host(emptyChat())],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(body.getByText("This chat is empty.")).toBeVisible(),
		);
	},
};

/** The messages are cut by the card's own rules: four at most, 220 characters each. */
export const LongMessages: Story = {
	decorators: [host(stressChat(), { title: `${"Settings ".repeat(20)}` })],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		const list = await body.findByRole("list");
		await waitFor(() => expect(list).toBeVisible());
		expect(within(list).getAllByRole("listitem").length).toBeLessThanOrEqual(4);
		const card = list.closest<HTMLElement>("[data-slot='hover-card-content']");
		if (!card) throw new Error("hover card not found");
		await waitFor(() => expect(layoutProblems(card)).toEqual([]));
	},
};

export const HostLoading: Story = {
	decorators: [host(null, { state: "loading" })],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(body.getByLabelText("Loading chat")).toBeVisible(),
		);
	},
};

/** No host knows the workspace, so the chat cannot be read. */
export const Unavailable: Story = {
	decorators: [host(null, { state: "unknown-workspace" })],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(
				body.getByText(
					"This chat may have been removed or you may not have access.",
				),
			).toBeVisible(),
		);
	},
};
