import { afterEach, expect, mock, test } from "bun:test";
import { deriveTimeline, emptySnapshot, reduceMany } from "@superset/chat/core";
import type { DurableEnvelope, DurableEvent } from "@superset/chat/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	type RenderResult,
	render,
} from "@testing-library/react";
import { SandboxAccessContext } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import { pageLinkFinder } from "../../../../../../../../utils/pageLinks";
import { ChatPaneActionsProvider } from "../../../../../../providers/ChatPaneActionsProvider";
import {
	type TurnFailureActions,
	TurnFailureActionsProvider,
} from "../../../../../../providers/TurnFailureActionsProvider";
import { transcriptRows } from "../../../../utils/transcriptRows";
import { TurnStatusRow } from "./TurnStatusRow";

afterEach(cleanup);

function openMenu(view: RenderResult) {
	fireEvent.keyDown(view.getByLabelText("More actions"), { key: "Enter" });
}

function journal(events: DurableEvent[]): DurableEnvelope[] {
	return events.map((event, index) => ({
		v: 1,
		sessionId: "s1",
		ts: index,
		cursor: { epoch: "e1", seq: index + 1 },
		event,
	}));
}

test("a reopened chat shows its failed turn as one card, and Continue continues it", () => {
	const stored = journal([
		{
			type: "item",
			turnId: "t1",
			item: {
				id: "u1",
				kind: "user_message",
				clientId: "c1",
				startedAtMs: 1,
				content: [{ type: "text", text: "build it" }],
			},
		},
		{
			type: "item",
			turnId: "t1",
			item: {
				id: "n1",
				kind: "notice",
				noticeKind: "error",
				text: "acp agent exited (code 1)\n\nSegmentation fault",
				startedAtMs: 3,
			},
		},
		{
			type: "turn",
			turn: {
				id: "t1",
				status: "failed",
				error: {
					message: "acp agent exited (code 1)",
					kind: "crashed",
					detail: "Segmentation fault",
				},
				startedAtMs: 2,
				completedAtMs: 4,
			},
		},
	]);
	const rows = transcriptRows(
		deriveTimeline(reduceMany(emptySnapshot(), stored)),
		[],
		new Set(),
		pageLinkFinder("https://app.superset.sh"),
	);
	const status = rows.find((row) => row.kind === "turn_status");
	if (status?.kind !== "turn_status") throw new Error("no status row");
	const continueTask = mock(() => {});
	const actions: TurnFailureActions = {
		blocked: false,
		continueTask,
		dismissed: new Set(),
		setDismissed: () => {},
	};

	const view = render(
		<TurnFailureActionsProvider value={actions}>
			<TurnStatusRow
				error={status.error}
				latest={status.latest}
				status={status.status}
				turnId={status.turnId}
			/>
		</TurnFailureActionsProvider>,
	);

	const card = view.container.querySelector('[data-turn-failure="crashed"]');
	expect(card?.textContent).toContain("The agent crashed");
	expect(card?.textContent).toContain("acp agent exited (code 1)");
	expect(card?.textContent).not.toContain("Segmentation fault");
	openMenu(view);
	fireEvent.click(view.getByText("Show details"));
	expect(card?.textContent).toContain("Segmentation fault");
	expect(rows.filter((row) => row.kind === "item").length).toBe(1);
	fireEvent.click(view.getByText("Continue"));
	expect(continueTask).toHaveBeenCalledTimes(1);
});

test("a turn the user stopped is one quiet line", () => {
	const view = render(
		<TurnStatusRow error={undefined} latest status="interrupted" turnId="t1" />,
	);
	expect(view.container.textContent).toBe("Stopped");
	expect(view.container.querySelector("[data-turn-failure]")).toBeNull();
});

test("a stop the agent recorded says the user stopped it, and whether it was at a tool call", () => {
	const line = (userStop: "response" | "tool_use") =>
		render(
			<TurnStatusRow
				error={undefined}
				latest={false}
				status="interrupted"
				turnId="t1"
				userStop={userStop}
			/>,
		).container;
	expect(line("response").textContent).toBe("You stopped this response");
	expect(line("tool_use").textContent).toBe(
		"You stopped this response at a tool call",
	);
	expect(line("response").querySelector("button, textarea")).toBeNull();
});

test("a turn the usage limit stopped is one quiet line, not a failure card", () => {
	const view = render(
		<TurnStatusRow
			error={{ message: "You've hit your usage limit", kind: "usage_limit" }}
			latest
			status="failed"
			turnId="t1"
		/>,
	);
	expect(view.container.textContent).toBe("Stopped by the usage limit");
	expect(view.container.querySelector("[data-turn-failure]")).toBeNull();
	expect(view.queryByText("Copy error")).toBeNull();
});

test("a spend limit the host did not classify is a limit notice, not a red failure", () => {
	const view = render(
		<TurnFailureActionsProvider
			value={{
				blocked: false,
				continueTask: () => {},
				dismissed: new Set(),
				setDismissed: () => {},
				changeModel: () => {},
			}}
		>
			<TurnStatusRow
				error={{
					message:
						"You have reached your specified workspace API usage limits.",
					kind: "unknown",
				}}
				latest
				status="failed"
				turnId="t1"
			/>
		</TurnFailureActionsProvider>,
	);
	const card = view.container.querySelector(
		'[data-turn-failure="usage_limit"]',
	);
	expect(card?.getAttribute("role")).toBe("status");
	expect(card?.textContent).toContain("Usage limit reached");
	expect(view.getByText("Switch account").closest("button")).toBeTruthy();
	openMenu(view);
	for (const action of ["Change model", "Continue"]) {
		expect(view.getByText(action)).toBeTruthy();
	}
	expect(card?.textContent).not.toContain("workspace API usage limits");
	fireEvent.click(view.getByText("Show details"));
	expect(card?.textContent).toContain("workspace API usage limits");
});

test("an unclassified limit on an agent with switchable logins opens the account menu from Switch account", () => {
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<TurnFailureActionsProvider
				value={{
					blocked: false,
					continueTask: () => {},
					dismissed: new Set(),
					setDismissed: () => {},
					changeModel: () => {},
					accountSwitch: { agent: "claude", hostUrl: null },
				}}
			>
				<TurnStatusRow
					error={{
						message: "Claude AI usage limit reached|1794450000",
						kind: "unknown",
					}}
					latest
					status="failed"
					turnId="t1"
				/>
			</TurnFailureActionsProvider>
		</QueryClientProvider>,
	);
	const trigger = view.getByRole("button", { name: "Switch account" });
	expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
	openMenu(view);
	expect(view.getAllByText("Switch account")).toHaveLength(1);
	expect(view.getByText("Change model")).toBeTruthy();
});

test("an older Claude process exit can restart the agent without prompting the dead session", () => {
	const continueAfterFailure = mock(async () => true);
	const continueTask = mock(() => {});
	const view = render(
		<TurnFailureActionsProvider
			value={{
				blocked: false,
				continueTask,
				continueAfterFailure,
				dismissed: new Set(),
				setDismissed: () => {},
			}}
		>
			<TurnStatusRow
				error={{
					kind: "unknown",
					message:
						"Internal error: The Claude Agent process exited unexpectedly. Please start a new session.",
				}}
				latest
				status="failed"
				turnId="t1"
			/>
		</TurnFailureActionsProvider>,
	);
	const button = view.getByRole("button", { name: "Continue" });
	fireEvent.click(button);
	fireEvent.click(button);
	expect(continueAfterFailure).toHaveBeenCalledTimes(1);
	expect(continueAfterFailure).toHaveBeenCalledWith("t1");
	expect(continueTask).not.toHaveBeenCalled();
});

function authCard(actions: Partial<TurnFailureActions>) {
	return render(
		<TurnFailureActionsProvider
			value={{
				blocked: false,
				continueTask: () => {},
				dismissed: new Set(),
				setDismissed: () => {},
				...actions,
			}}
		>
			<TurnStatusRow
				error={{ message: "Not logged in. Please run /login", kind: "auth" }}
				latest
				status="failed"
				turnId="t1"
			/>
		</TurnFailureActionsProvider>,
	);
}

test("an auth failure offers Sign in", () => {
	const view = authCard({});
	expect(view.container.textContent).toContain("Sign in to continue");
	expect(view.getByText("Sign in")).toBeTruthy();
});

test("an auth failure in manual mode offers no sign-in: Continue or agent settings", () => {
	const restartAndContinue = mock(async () => true);
	const openAgentSettings = mock(() => {});
	const view = authCard({
		manualSignIn: true,
		openAgentSettings,
		restartAndContinue,
		changeModel: () => {},
		startNewChat: async () => true,
	});
	expect(view.container.textContent).toContain("The agent is signed out");
	expect(view.container.textContent).toContain("Manual mode is on");
	openMenu(view);
	expect(view.queryByText("Sign in")).toBeNull();
	expect(view.queryByText("Sign in to continue")).toBeNull();
	expect(view.queryByText("Change model")).toBeNull();
	expect(view.queryByText("Start a new chat")).toBeNull();
	fireEvent.click(view.getByText("Agent settings"));
	expect(openAgentSettings).toHaveBeenCalledTimes(1);
	fireEvent.click(view.getByText("Continue"));
	expect(restartAndContinue).toHaveBeenCalledTimes(1);
});

test("a turn cut off when Paradev closed is a quiet paused line that resumes", () => {
	const continueTask = mock(() => {});
	const view = render(
		<TurnFailureActionsProvider
			value={{
				blocked: false,
				continueTask,
				dismissed: new Set(),
				setDismissed: () => {},
			}}
		>
			<TurnStatusRow
				error={{ message: "Paradev closed", kind: "host_stopped" }}
				latest
				status="interrupted"
				turnId="t1"
			/>
		</TurnFailureActionsProvider>,
	);

	expect(view.container.querySelector("[data-turn-failure]")).toBeNull();
	expect(view.container.textContent).toContain("Paused when Paradev closed");
	fireEvent.click(view.getByText("Resume"));
	expect(continueTask).toHaveBeenCalledTimes(1);
});

test("an older paused turn offers no Resume", () => {
	const view = render(
		<TurnStatusRow
			error={{ message: "Paradev closed", kind: "host_stopped" }}
			latest={false}
			status="interrupted"
			turnId="t1"
		/>,
	);
	expect(view.container.textContent).toBe("Paused when Paradev closed");
});

test("a cloud workspace shows no paused row", () => {
	const view = render(
		<SandboxAccessContext.Provider
			value={{
				targets: [
					{
						workspaceId: "w1",
						organizationId: "o1",
						url: "https://box",
						desktopUrl: "https://box/desktop",
					},
				],
				isReady: true,
				agentsToRestart: null,
				usageRefusal: null,
				wakeOpenWorkspace: async () => {},
			}}
		>
			<ChatPaneActionsProvider workspaceId="w1">
				<TurnStatusRow
					error={{ message: "Paradev closed", kind: "host_stopped" }}
					latest
					status="interrupted"
					turnId="t1"
				/>
			</ChatPaneActionsProvider>
		</SandboxAccessContext.Provider>,
	);
	expect(view.container.textContent).toBe("");
});
