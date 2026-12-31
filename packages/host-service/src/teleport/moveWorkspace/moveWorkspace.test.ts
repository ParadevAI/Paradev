import { describe, expect, test } from "bun:test";
import type { ApiClient } from "../../types";
import { beginWorkspaceMove, type WorkspaceMoveDeps } from "./moveWorkspace";

type Call = [string, unknown];

function fakes(options: {
	fetchFails?: boolean;
	attachLost?: boolean;

	createdAfterPolls?: number;
	environmentRepository?: string;
	destinationProject?: "found" | "none" | "old-host";
	cloudCreateReplyIsLost?: boolean;
	statusAfterLostReply?: string;
	endsWhilePreparing?: boolean;
	chatCannotMove?: boolean;
	importFails?: boolean;
	chatMoveStatus?: string;
}) {
	const calls: Call[] = [];
	const record =
		<T>(name: string, answer: (input: never) => T) =>
		async (input: unknown) => {
			calls.push([name, input]);
			return answer(input as never);
		};
	let polls = 0;
	let finishPrepare = () => {};
	const api = {
		workspaceMove: {
			begin: { mutate: record("begin", () => ({ workspaceMoveId: "move-1" })) },
			heartbeat: {
				mutate: record("heartbeat", () =>
					options.endsWhilePreparing
						? { alive: false, error: "Cancelled" }
						: { alive: true },
				),
			},
			attach: {
				mutate: record("attach", () => {
					if (options.attachLost) throw new Error("lost reply");
					return {
						moves: [{ moveId: "chat-move-1", chatSessionId: "chat-1" }],
						skipped: [{ chatSessionId: "chat-2" }],
					};
				}),
			},
			abandon: {
				mutate: record("abandon", () => {
					finishPrepare();
					return { ok: true };
				}),
			},
			latest: {
				query: record("latest", () => ({
					id: "move-1",
					status: options.cloudCreateReplyIsLost
						? (options.statusAfterLostReply ?? "moving")
						: "failed",
				})),
			},
		},
		environment: {
			get: {
				query: record("environmentGet", () => ({
					repositories: [
						{ fullName: options.environmentRepository ?? "Acme/App" },
					],
				})),
			},
		},
		cloudWorkspace: {
			create: {
				mutate: record("cloudCreate", () => {
					if (options.cloudCreateReplyIsLost) throw new Error("socket closed");
					return {
						id: "cloud-ws",
						skippedChats: [{ chatSessionId: "chat-2" }],
					};
				}),
			},
		},
		chatMove: {
			claim: {
				mutate: record("claim", () => ({
					workspaceId: "new-ws",
					chatSessionId: "chat-1",
					session: { harnessSessionId: "harness-1" },
				})),
			},
			events: {
				query: record("events", () => ({ events: [], nextAfterSeq: null })),
			},
			complete: { mutate: record("complete", () => ({ ok: true })) },
			fail: { mutate: record("fail", () => ({ ok: true })) },
			latest: {
				query: record("chatLatest", () => ({
					id: "chat-move-1",
					status: options.chatMoveStatus ?? "failed",
				})),
			},
		},
	} as unknown as ApiClient;
	const host = {
		teleport: {
			findProject: {
				query: record("findProject", () => {
					if (options.destinationProject === "old-host") {
						throw new Error(
							'No procedure found on path "teleport.findProject"',
						);
					}
					return {
						projectId:
							options.destinationProject === "none" ? null : "project-1",
					};
				}),
			},
			fetchBranch: {
				mutate: record("fetchBranch", () => {
					if (options.fetchFails) throw new Error("fetch failed");
					return { branch: "superset/teleport-1" };
				}),
			},
			importChat: {
				mutate: record("importChat", () => {
					if (options.importFails) throw new Error("disk full");
					return {};
				}),
			},
			continueChat: { mutate: record("continueChat", () => ({})) },
		},
		workspaces: {
			createEnqueued: {
				mutate: record("createEnqueued", () => ({ workspaceId: "new-ws" })),
			},
		},
		workspace: {
			get: {
				query: record("get", () => {
					polls += 1;
					if (polls <= (options.createdAfterPolls ?? 0)) {
						throw Object.assign(new Error("missing"), {
							data: { code: "NOT_FOUND" },
						});
					}
					return { id: "new-ws", branch: "feature" };
				}),
			},
		},
		workspaceCleanup: {
			destroy: { mutate: record("destroy", () => ({})) },
		},
	};
	const released: string[][] = [];
	const reasons: (string | null)[] = [];
	const prepared = options.chatCannotMove
		? { branch: "", chats: [], skipped: [{ reason: "unsupported_agent" }] }
		: {
				branch: "superset/teleport-1",
				chats: [{ chatSessionId: "chat-1" }, { chatSessionId: "chat-2" }],
				skipped: [],
			};
	const deps: WorkspaceMoveDeps = {
		api,
		organizationId: "org-1",
		fromHostId: "this-host",
		repositoryOf: async () => "acme/app",
		prepare: () =>
			options.endsWhilePreparing
				? new Promise((resolve) => {
						finishPrepare = () => resolve(prepared);
					})
				: Promise.resolve(prepared),
		releaseChats: async (ids, reason) => {
			released.push(ids);
			reasons.push(reason);
		},
		destinationHost: async () =>
			host as unknown as Awaited<
				ReturnType<WorkspaceMoveDeps["destinationHost"]>
			>,
		heartbeatMs: options.endsWhilePreparing ? 1 : 60_000,
		createPollMs: 1,
		newWorkspaceId: () => "new-ws",
	};
	const names = () => calls.map(([name]) => name);
	return { deps, calls, names, released, reasons };
}

describe("beginWorkspaceMove", () => {
	test("moves to a computer: makes the workspace there, attaches it, then carries each chat over", async () => {
		const { deps, calls, names, released } = fakes({ createdAfterPolls: 2 });
		const { workspaceMoveId, done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "computer", hostId: "other-host" },
		});
		await done;

		expect(workspaceMoveId).toBe("move-1");
		expect(calls[0]).toEqual([
			"findProject",
			{ repositoryFullName: "acme/app" },
		]);
		expect(calls[1]).toEqual([
			"begin",
			{
				fromWorkspaceId: "ws-1",
				fromHostId: "this-host",
				toHostId: "other-host",
			},
		]);
		expect(names()).toEqual([
			"findProject",
			"begin",
			"fetchBranch",
			"createEnqueued",
			"get",
			"get",
			"get",
			"attach",
			"claim",
			"events",
			"importChat",
			"complete",
			"continueChat",
		]);
		expect(calls.find(([name]) => name === "createEnqueued")?.[1]).toEqual({
			id: "new-ws",
			projectId: "project-1",
			branch: "superset/teleport-1",
			skipBranchPrefix: true,
			name: "Feature",
		});
		expect(released).toEqual([["chat-2"]]);
	});

	test("moves to the cloud: the new cloud workspace takes the chats", async () => {
		const { deps, calls, names, released } = fakes({});
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "cloud", environmentId: "env-1" },
		});
		await done;

		expect(names()).toEqual(["environmentGet", "begin", "cloudCreate"]);
		expect(calls[2]?.[1]).toMatchObject({
			organizationId: "org-1",
			environmentId: "env-1",
			branch: "superset/teleport-1",
			move: { workspaceMoveId: "move-1", chatSessionIds: ["chat-1", "chat-2"] },
		});
		expect(released).toEqual([["chat-2"]]);
	});

	test("moves chats into a workspace that exists, with no push and no new workspace", async () => {
		const { deps, calls, names } = fakes({});
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: {
				kind: "workspace",
				hostId: "this-host",
				workspaceId: "ws-of-another-project",
			},
		});
		await done;

		expect(names()).toEqual([
			"get",
			"begin",
			"attach",
			"claim",
			"events",
			"importChat",
			"complete",
			"continueChat",
		]);
		expect(calls.find(([name]) => name === "begin")?.[1]).toEqual({
			fromWorkspaceId: "ws-1",
			fromHostId: "this-host",
			toHostId: "this-host",
			chatsOnly: true,
		});
		expect(calls.find(([name]) => name === "attach")?.[1]).toEqual({
			workspaceMoveId: "move-1",
			toWorkspaceId: "ws-of-another-project",
			branch: "feature",
			chatSessionIds: ["chat-1", "chat-2"],
		});
	});

	test.each([
		["failed", "disk full"],
		["ready", null],
	])("a chat whose move ends %s after the hand-off is released with %p", async (chatMoveStatus, reason) => {
		const { deps, released, reasons } = fakes({
			importFails: true,
			chatMoveStatus,
		});
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "workspace", hostId: "host-b", workspaceId: "ws-9" },
		});

		await done;
		expect(released).toEqual([["chat-2"], ["chat-1"]]);
		expect(reasons).toEqual(["The destination did not take this chat", reason]);
	});

	test("forwards the captured transcript and skipped count when the destination exists", async () => {
		const { deps, calls } = fakes({});
		const snapshot = { transcriptId: "transcript", epoch: "epoch", seq: 5 };
		const { done } = await beginWorkspaceMove(
			{
				...deps,
				prepare: async () => ({
					branch: "",
					chats: [{ chatSessionId: "chat-1", snapshot }],
					skipped: [{ reason: "unsupported_agent" }],
				}),
			},
			{
				workspaceId: "ws-1",
				name: "Feature",
				destination: {
					kind: "workspace",
					hostId: "this-host",
					workspaceId: "ws-of-another-project",
				},
			},
		);
		await done;
		expect(calls.find(([name]) => name === "attach")?.[1]).toMatchObject({
			snapshots: [{ chatSessionId: "chat-1", ...snapshot }],
			skippedCount: 1,
		});
	});
	test("a chat that cannot move into a workspace fails the move with the reason", async () => {
		const { deps, names } = fakes({ chatCannotMove: true });
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: {
				kind: "workspace",
				hostId: "this-host",
				workspaceId: "ws-of-another-project",
			},
		});

		await expect(done).rejects.toThrow("Only Claude chats move");
		expect(names()).not.toContain("attach");
		expect(names()).toContain("abandon");
	});
	test("keeps a destination that may have accepted attach", async () => {
		const { deps, names } = fakes({ attachLost: true });
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "computer", hostId: "other-host" },
		});
		await expect(done).rejects.toThrow("lost reply");
		expect(names()).toContain("attach");
		expect(names()).not.toContain("destroy");
		expect(names()).toContain("abandon");
	});

	test("a failure after the move starts abandons it and releases every chat", async () => {
		const { deps, calls, names, released, reasons } = fakes({
			fetchFails: true,
		});
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "computer", hostId: "other-host" },
		});

		await expect(done).rejects.toThrow("fetch failed");
		expect(names()).toEqual([
			"findProject",
			"begin",
			"fetchBranch",
			"abandon",
			"latest",
		]);
		expect(calls.at(-2)?.[1]).toEqual({
			workspaceMoveId: "move-1",
			error: "fetch failed",
		});
		expect(released).toEqual([["chat-1", "chat-2"]]);
		expect(reasons).toEqual(["fetch failed"]);
	});

	test.each([
		"moving",
		"ready",
		"partial",
	])("a failure that leaves the move %s gives no reason to start the agents again", async (statusAfterLostReply) => {
		const { deps, released, reasons } = fakes({
			cloudCreateReplyIsLost: true,
			statusAfterLostReply,
		});
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "cloud", environmentId: "env-1" },
		});

		await expect(done).rejects.toThrow("socket closed");
		expect(released).toEqual([["chat-1", "chat-2"]]);
		expect(reasons).toEqual([null]);
	});

	test("a move that ends while this host prepares releases the prepared chats", async () => {
		const { deps, released, reasons } = fakes({ endsWhilePreparing: true });
		const releasedPrepared = new Promise<void>((resolve) => {
			const release = deps.releaseChats;
			deps.releaseChats = async (ids, reason) => {
				await release(ids, reason);
				if (ids.length > 0) resolve();
			};
		});
		const { done } = await beginWorkspaceMove(deps, {
			workspaceId: "ws-1",
			name: "Feature",
			destination: { kind: "cloud", environmentId: "env-1" },
		});

		await expect(done).rejects.toThrow("Cancelled");
		await releasedPrepared;
		expect(released.filter((ids) => ids.length > 0)).toEqual([
			["chat-1", "chat-2"],
		]);
		expect(reasons).toEqual(["Cancelled", "Cancelled"]);
	});

	describe("refuses before anything changes", () => {
		const refusals = [
			{
				name: "a cloud environment for another repository",
				options: { environmentRepository: "acme/other" },
				destination: { kind: "cloud", environmentId: "env-1" },
				message: "That cloud environment does not open acme/app",
			},
			{
				name: "a computer without the project",
				options: { destinationProject: "none" },
				destination: { kind: "computer", hostId: "other-host" },
				message: "Add acme/app as a project on that device first",
			},
			{
				name: "a computer on a release without the lookup",
				options: { destinationProject: "old-host" },
				destination: { kind: "computer", hostId: "other-host" },
				message: "Update Paradev on that device to move workspaces to it",
			},
		] as const;
		for (const refusal of refusals) {
			test(refusal.name, async () => {
				const { deps, names, released } = fakes(refusal.options);
				const prepared: string[] = [];
				const prepare = deps.prepare;
				deps.prepare = (workspaceId, signal) => {
					prepared.push(workspaceId);
					return prepare(workspaceId, signal);
				};

				await expect(
					beginWorkspaceMove(deps, {
						workspaceId: "ws-1",
						name: "Feature",
						destination: refusal.destination,
					}),
				).rejects.toThrow(refusal.message);
				expect(names()).not.toContain("begin");
				expect(prepared).toEqual([]);
				expect(released).toEqual([]);
			});
		}
	});
});
