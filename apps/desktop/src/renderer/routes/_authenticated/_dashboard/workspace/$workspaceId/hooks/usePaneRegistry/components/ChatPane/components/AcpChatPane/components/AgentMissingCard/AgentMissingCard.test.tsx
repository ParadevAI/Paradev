import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "lib/trpc/routers";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { AgentMissingCard } from "./AgentMissingCard";

afterEach(cleanup);

const DETAIL = "claude was not found, so this chat cannot start.";

describe("AgentMissingCard", () => {
	test("replaces the raw error with an install offer and keeps it in the menu", () => {
		render(
			<AgentMissingCard
				agent="claude"
				detail={DETAIL}
				otherAgents={[{ presetId: "codex", label: "Codex" }]}
				onUseAgent={() => {}}
				onRetry={() => {}}
			/>,
		);
		expect(screen.getByText("Claude Code")).toBeTruthy();
		expect(screen.getByText("Not installed on this computer")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
		expect(screen.queryByText(DETAIL)).toBeNull();
		fireEvent.keyDown(screen.getByLabelText("More actions"), { key: "Enter" });
		expect(screen.getByRole("menuitem", { name: "Codex" })).toBeTruthy();
		fireEvent.click(screen.getByText("Show details"));
		expect(screen.getByText(DETAIL)).toBeTruthy();
	});

	test("offers no other agent when there is none", () => {
		render(
			<AgentMissingCard
				agent="codex"
				otherAgents={[]}
				onUseAgent={() => {}}
				onRetry={() => {}}
			/>,
		);
		expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
		expect(screen.queryByLabelText("More actions")).toBeNull();
	});

	test("offers Try again straight away when the agent was installed elsewhere", () => {
		render(
			<AgentMissingCard
				agent="claude"
				detail={DETAIL}
				installed
				otherAgents={[]}
				onUseAgent={() => {}}
				onRetry={() => {}}
			/>,
		);
		expect(screen.getByText("Installed")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
		expect(screen.queryByLabelText("More actions")).toBeNull();
	});

	test("an install too old for chat offers an update, or Try again when it is the user's own", () => {
		const outdated = { version: "2.0.1", minVersion: "2.1.226" };
		render(
			<AgentMissingCard
				agent="claude"
				outdated={{ ...outdated, ownInstall: false }}
				otherAgents={[]}
				onUseAgent={() => {}}
				onRetry={() => {}}
			/>,
		);
		expect(screen.getByText(/Version 2\.0\.1 is too old/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "Update" })).toBeTruthy();
		cleanup();

		render(
			<AgentMissingCard
				agent="claude"
				outdated={{ ...outdated, ownInstall: true }}
				otherAgents={[]}
				onUseAgent={() => {}}
				onRetry={() => {}}
			/>,
		);
		expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
		expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
	});

	test("a manual install below the minimum still needs an update after Check again", async () => {
		const link: TRPCLink<AppRouter> =
			() =>
			({ op }) =>
				observable((observer) => {
					if (op.path === "codingAgents.install") {
						observer.next({
							result: {
								type: "data",
								data: { stage: "failed", reason: "unsupported" },
							},
						});
					} else if (op.path === "codingAgents.status") {
						observer.next({
							result: {
								data: { installed: true, usable: false, version: "2.0.1" },
							},
						});
					}
					observer.complete();
				});
		const queryClient = new QueryClient();
		const client = electronTrpc.createClient({ links: [link] });
		render(
			<electronTrpc.Provider client={client} queryClient={queryClient}>
				<AgentMissingCard
					agent="claude"
					outdated={{
						version: "2.0.1",
						minVersion: "2.1.226",
						ownInstall: false,
					}}
					otherAgents={[]}
					onUseAgent={() => {}}
					onRetry={() => {}}
				/>
			</electronTrpc.Provider>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Update" }));
		fireEvent.click(await screen.findByRole("button", { name: "Check again" }));
		expect(await screen.findByRole("button", { name: "Update" })).toBeTruthy();
		expect(screen.queryByText("Installed")).toBeNull();
	});
});
