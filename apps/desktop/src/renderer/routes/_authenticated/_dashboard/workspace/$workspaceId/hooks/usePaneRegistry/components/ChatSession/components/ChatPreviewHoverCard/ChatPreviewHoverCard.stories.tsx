import type { Meta, StoryContext, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import type { UseHostWorkspacesResult } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import {
	removeHostServiceSecret,
	setHostServiceSecret,
} from "renderer/lib/host-service-auth";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	ChatScript,
	emptyChat,
	STORY_WORKSPACE_ID,
	shortChat,
	stressChat,
} from "../Transcript/fixtures";
import { ChatPreviewHoverCard } from "./ChatPreviewHoverCard";

const HOST_URL = "http://host.invalid";
const MACHINE_ID = "story-machine";
const SESSION_ID = "story-linked-chat";

type HostState = "ready" | "unknown-workspace" | "loading";

type LinkedChat = {
	chat: ChatScript | null;
	title?: string | null;
	host?: HostState;
	harness?: string;
};

const hostRequests = fn();

/**
 * The host answers `getSession` and `getItems` from the story's chat, as
 * plain tRPC batch JSON. Every other request goes to the real fetch.
 */
function answerHost({
	chat,
	harness,
	title = "Settings page dark mode",
}: LinkedChat) {
	const realFetch = window.fetch;
	const answer = async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(
			typeof input === "string" || input instanceof URL ? input : input.url,
		);
		if (url.origin !== new URL(HOST_URL).origin) return realFetch(input, init);
		const procedures = url.pathname.split("/").pop()?.split(",") ?? [];
		hostRequests(procedures);
		const answers = procedures.map((procedure) => {
			if (procedure === "getSession")
				return {
					session: chat
						? {
								sessionId: SESSION_ID,
								scopeId: STORY_WORKSPACE_ID,
								title,
								harness: harness ?? "claude-acp",
								status: "idle",
							}
						: null,
				};
			if (procedure === "getItems")
				return { ok: true, envelopes: chat?.envelopes().slice(-60) ?? [] };
			throw new Error(`No story answer for ${procedure}`);
		});
		return new Response(
			JSON.stringify(answers.map((data) => ({ result: { data } }))),
			{ headers: { "content-type": "application/json" } },
		);
	};
	window.fetch = answer as typeof fetch;
	setHostServiceSecret(HOST_URL, "story-secret");
	return () => {
		window.fetch = realFetch;
		removeHostServiceSecret(HOST_URL);
	};
}

function StoryHost({
	children,
	state,
}: {
	children: ReactNode;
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
		return client;
	});
	const rows =
		state === "ready"
			? [
					{
						id: STORY_WORKSPACE_ID,
						hostId: MACHINE_ID,
						organizationId: "story-organization",
					},
				]
			: [];
	const workspaces = {
		workspaces: rows,
		archivedWorkspaces: [],
		findWorkspace: (id: string) => rows.find((row) => row.id === id),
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

function linkedChat(context: StoryContext): LinkedChat {
	return context.parameters.linkedChat as LinkedChat;
}

const meta = {
	component: ChatPreviewHoverCard,
	parameters: { linkedChat: { chat: shortChat() } satisfies LinkedChat },
	beforeEach: (context) => {
		hostRequests.mockClear();
		return answerHost(linkedChat(context));
	},
	decorators: [
		(Story, context) => (
			<StoryHost state={linkedChat(context).host ?? "ready"}>
				<Story />
			</StoryHost>
		),
	],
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

/** Nothing is asked before the pointer arrives; then the host gives the chat. */
export const Ready: Story = {
	play: async ({ canvasElement }) => {
		await expect(hostRequests).not.toHaveBeenCalled();
		const body = await hoverLink(canvasElement);
		const title = await body.findByText("Settings page dark mode");
		await waitFor(() => expect(title).toBeVisible());
		await expect(hostRequests).toHaveBeenCalledWith(["getSession"]);
		await expect(hostRequests).toHaveBeenCalledWith(["getItems"]);
	},
};

const paged = new ChatScript();
for (let i = 0; i < 31; i++) {
	paged.turn();
	paged.user("Check the page");
	paged.agent('::browser-complete{title="Browser status"}\nPage checked.');
}

export const PagedReply: Story = {
	parameters: { linkedChat: { chat: paged, harness: "codex-acp" } },
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		const list = await body.findByRole("list");
		await waitFor(() => expect(list).toBeVisible());
		expect(list).toHaveTextContent("Page checked.");
		expect(list).not.toHaveTextContent("::browser-complete");
	},
};

export const Untitled: Story = {
	parameters: { linkedChat: { chat: shortChat(), title: null } },
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() => expect(body.getByText("Chat")).toBeVisible());
	},
};

export const EmptyChat: Story = {
	parameters: { linkedChat: { chat: emptyChat() } },
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(body.getByText("This chat is empty.")).toBeVisible(),
		);
	},
};

/** The messages are cut by the card's own rules: four at most, 220 characters each. */
export const LongMessages: Story = {
	parameters: {
		linkedChat: { chat: stressChat(), title: "Settings ".repeat(20) },
	},
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		const list = await body.findByRole("list");
		await waitFor(() => expect(list).toBeVisible());
		expect(within(list).getAllByRole("listitem").length).toBeLessThanOrEqual(4);
		const card = list.closest("[data-slot='hover-card-content']");
		if (!card) throw new Error("hover card not found");
		expectInsideBox(card);
		expectNoSqueezedText(card);
	},
};

/** The host has no such chat in this workspace. */
export const ChatNotFound: Story = {
	parameters: { linkedChat: { chat: null } },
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

export const HostLoading: Story = {
	parameters: { linkedChat: { chat: null, host: "loading" } },
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(body.getByLabelText("Loading chat")).toBeVisible(),
		);
		await expect(hostRequests).not.toHaveBeenCalled();
	},
};

/** No host knows the workspace, so the chat cannot be read. */
export const Unavailable: Story = {
	parameters: { linkedChat: { chat: null, host: "unknown-workspace" } },
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(
				body.getByText(
					"This chat may have been removed or you may not have access.",
				),
			).toBeVisible(),
		);
		await expect(hostRequests).not.toHaveBeenCalled();
	},
};
