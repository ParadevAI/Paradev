import { db, dbWs } from "@superset/db/client";
import {
	cloudWorkspaceRepositories,
	cloudWorkspaces,
	cloudWorkspaceTags,
	cloudWorkspaceVisibilityEnum,
	environments,
	githubRepositories,
	users,
} from "@superset/db/schema";
import { MAX_ATTACHMENTS } from "@superset/shared/attachment-limits";
import { MACHINE_SIZES, machineSpec } from "@superset/shared/billing";
import {
	CLOUD_AGENT_PROMPT_MAX_LENGTH,
	isCloudAgentId,
} from "@superset/shared/cloud-agent-launch";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { createConcurrencyLimit } from "@superset/shared/concurrency-limit";
import { CLOUD_WORKSPACE_NOT_STARTED_KEY } from "@superset/shared/sandbox/access";
import {
	normalizeWorkspaceTags,
	workspaceTagsInputSchema,
} from "@superset/shared/workspace-tags";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../env";
import {
	organizationMachineSizes,
	resolveMachineSize,
} from "../../lib/billing/plan";
import {
	assertCloudAccess,
	assertMember,
	cloudAccess,
	isMember,
	type MemberContext,
	organizationOrFirst,
} from "../../lib/cloud-guards";
import { logControl } from "../../lib/control-log";
import { nudge, readWorkspaceForwards } from "../../lib/realtime";
import {
	CloudWorkspaceNotStartedError,
	describeSandbox,
	HOST_SERVICE_PORT,
	listRemoteBranches,
	loadRepositories,
	mintSandboxGateAccess,
	primaryRepository,
	SandboxNotReadyError,
	SandboxUnavailableError,
	stopAndSnapshot,
} from "../../lib/sandbox";
import { acpChatEnabled } from "../../lib/user-settings";
import { pushWorkspaceAccess } from "../../lib/workspace-access";
import { personProcedure, userError } from "../../trpc";
import { hostServiceMutation } from "../automation/relay-client";
import { MAX_MOVED_CHATS } from "../chat-move/schema";
import {
	attachWorkspaceMove,
	type SkippedChat,
} from "../chat-move/utils/createWorkspaceMove";
import { failChatMovesTo } from "../chat-move/utils/failChatMovesTo";
import { queueChatMovesTo } from "../chat-move/utils/queueChatMove";
import {
	canOpenWorkspace,
	isListed,
	loadVisibleWorkspace,
	notFound,
	visibleTo,
} from "./access";
import { cloudActivationTracking } from "./activation";
import { recordCloudWorkspaceActivity } from "./activity";
import { cloudAgentModes } from "./agent-modes";
import { archiveCloudWorkspace } from "./archive";
import { withClientStatus } from "./client-status";
import { organizationHasCloudWorkspaces } from "./has-cloud-workspaces";
import { assertMayBoot, queueSettleWorkspace } from "./meter";
import {
	nextSandboxNameFor,
	sandboxNameFor,
	withProvisionLock,
} from "./provision";
import { listPullRequests } from "./pull-requests";
import { cloudWorkspaceRecordRouter } from "./record";
import { queueWatch, recordSandboxAwake } from "./sandbox-expiry";
import { recordBoxStopped, recordStopSeen } from "./sandbox-sleep";
import {
	cloudAgentModesOutputSchema,
	cloudWorkspaceOutputSchema,
	createCloudWorkspaceOutputSchema,
	listCloudWorkspacesOutputSchema,
	setCloudWorkspaceTagsOutputSchema,
} from "./schema";
import { cloudWorkspaceSharingRouter } from "./sharing";
import {
	assertEnvironmentHasDrives,
	machineSizeNotAvailable,
	queueProvision,
	startCloudWorkspace,
} from "./start";
import { transitionCloudWorkspace } from "./transition";
import { restartCloudWorkspace, wakeCloudWorkspace } from "./wake";

const DESCRIPTION_PROMPT = [
	"Write this workspace's description for a teammate who has not seen it:",
	"what was asked, what is done, what is in progress or blocked, and any open pull requests.",
	'Read the git log, the diff against the default branch, and `gh pr list --head "$(git branch --show-current)"` to find out; do not change any files.',
	"Keep it to 2-4 sentences of markdown, and save it by piping it on stdin:",
	"`paradev workspaces description set <<'EOF'` followed by the description and `EOF`.",
].join(" ");

/**
 * A client addresses every live workspace it lists in one batched request,
 * and each address opens several sockets. Run unbounded, a large organization
 * runs the instance out of file descriptors; a wake is one per client and is
 * not held behind them.
 */
const limitAddress = createConcurrencyLimit(8);

/** The caller's cloud workspace, refused unless it exists, they may use it, and it is ready. */
async function loadReadyWorkspace(
	ctx: Parameters<typeof assertCloudAccess>[0] & MemberContext,
	id: string,
) {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, id),
	});
	if (!row) {
		throw userError({
			code: "NOT_FOUND",
			message: "Not found",
			i18nKey: "serverError.cloudWorkspace.notFound",
		});
	}
	await assertMember(ctx, row.organizationId);
	await assertCloudAccess(ctx, row.organizationId);
	if (!(await canOpenWorkspace(row, ctx.principal.userId))) throw notFound();
	if (!isLiveCloudWorkspaceStatus(row.status)) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: `Cloud workspace is ${row.status}`,
			cause: { kind: "CLOUD_WORKSPACE_NOT_READY", status: row.status },
		});
	}
	return row;
}

function stillStarting(cause?: unknown): TRPCError {
	return new TRPCError({
		code: "TIMEOUT",
		message: "Cloud workspace is still starting",
		cause,
	});
}

/** The box as the provider reports it, recorded on the row. A gone box is unavailable. */
async function readBox(row: typeof cloudWorkspaces.$inferSelect) {
	const box = await describeSandbox(row.providerSandboxId);
	if (!box) throw new SandboxUnavailableError(row.providerSandboxId);
	const { session } = box;
	if (session.endsAt) {
		await recordSandboxAwake(row.id, {
			expiresAt: session.endsAt,
			sessionId: session.id,
		});
	} else if (session.state !== "starting") {
		await recordStopSeen(row, {
			sessionId: session.id ?? row.sandboxSessionId,
		});
	}
	return {
		hostTarget: box.hostTarget,
		running: session.state === "running",
		vcpus: box.vcpus,
	};
}

/** Rethrows a box that did not start, or is gone, as a timeout to the client. */
function toUserError(error: unknown): never {
	if (
		error instanceof CloudWorkspaceNotStartedError ||
		error instanceof SandboxUnavailableError
	) {
		throw userError({
			code: "TIMEOUT",
			message: error.message,
			i18nKey: CLOUD_WORKSPACE_NOT_STARTED_KEY,
		});
	}
	if (error instanceof SandboxNotReadyError) throw stillStarting(error);
	throw error;
}

/** The caller's own tags per workspace, normalized and sorted; ids with none are absent. */
async function loadCallerTags(
	workspaceIds: string[],
	userId: string,
): Promise<Map<string, string[]>> {
	const byWorkspaceId = new Map<string, string[]>();
	if (workspaceIds.length === 0) return byWorkspaceId;
	const rows = await db
		.select({
			cloudWorkspaceId: cloudWorkspaceTags.cloudWorkspaceId,
			tag: cloudWorkspaceTags.tag,
		})
		.from(cloudWorkspaceTags)
		.where(
			and(
				inArray(cloudWorkspaceTags.cloudWorkspaceId, workspaceIds),
				eq(cloudWorkspaceTags.createdByUserId, userId),
			),
		);
	for (const row of rows) {
		const tags = byWorkspaceId.get(row.cloudWorkspaceId);
		if (tags) tags.push(row.tag);
		else byWorkspaceId.set(row.cloudWorkspaceId, [row.tag]);
	}
	for (const [id, tags] of byWorkspaceId) {
		byWorkspaceId.set(id, normalizeWorkspaceTags(tags));
	}
	return byWorkspaceId;
}

/**
 * Released desktop and mobile builds still read `presence`; it now lives in the realtime WorkspaceHub.
 * TODO(2026-10-26): drop `presence` from list and create once MINIMUM_DESKTOP_VERSION is past the release that stopped reading it.
 */
const NO_PRESENCE: never[] = [];

export const cloudWorkspaceRouter = {
	...cloudWorkspaceRecordRouter,
	sharing: cloudWorkspaceSharingRouter,

	/**
	 * Whether this account may use cloud workspaces. Clients decide their
	 * default location from it: a workspace command defaults to the cloud only
	 * for an account that can use it, so nobody else's commands change.
	 */
	available: personProcedure.query(async ({ ctx }) => {
		try {
			await assertCloudAccess(ctx, organizationOrFirst(ctx));
			return { available: true };
		} catch {
			return { available: false };
		}
	}),

	/** The gate a workspace's ticket URL is on, so a client can know that URL before the workspace exists. */
	gateOrigin: personProcedure.query(() => ({
		origin: env.SANDBOX_GATE_ORIGIN,
	})),

	list: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				archived: z.boolean().default(false),
			}),
		)
		.output(listCloudWorkspacesOutputSchema)
		.query(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			// Desktop 2.0.19 and older wait for this list before they place
			// any workspace in the sidebar, and wait forever on a refusal. An
			// organization with rows keeps the refusal: desktop prunes the
			// sidebar state of every row an answered list leaves out.
			if (
				ctx.client?.product === "desktop" &&
				!(await cloudAccess(ctx, input.organizationId)).enabled &&
				!(await organizationHasCloudWorkspaces(input.organizationId))
			) {
				return [];
			}
			await assertCloudAccess(ctx, input.organizationId);
			const rows = await db
				.select({
					workspace: cloudWorkspaces,
					createdBy: { userId: users.id, name: users.name, image: users.image },
				})
				.from(cloudWorkspaces)
				.leftJoin(users, eq(cloudWorkspaces.createdByUserId, users.id))
				.where(
					and(
						eq(cloudWorkspaces.organizationId, input.organizationId),
						visibleTo(ctx.principal.userId),
						isListed(input.archived),
					),
				)
				.orderBy(desc(cloudWorkspaces.createdAt));
			const tagsByWorkspaceId = await loadCallerTags(
				rows.map(({ workspace }) => workspace.id),
				ctx.principal.userId,
			);
			return rows.map(({ workspace, createdBy }) => ({
				...withClientStatus(ctx.client, workspace),
				createdBy,
				presence: NO_PRESENCE,
				tags: tagsByWorkspaceId.get(workspace.id) ?? [],
			}));
		}),

	/**
	 * The repositories each listed workspace checked out, by name, the one it
	 * opens on marked primary.
	 */
	repositories: personProcedure
		.input(z.object({ organizationId: z.string().uuid() }))
		.query(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			await assertCloudAccess(ctx, input.organizationId);
			const rows = await db
				.select({
					cloudWorkspaceId: cloudWorkspaceRepositories.cloudWorkspaceId,
					repositoryId: githubRepositories.id,
					fullName: githubRepositories.fullName,
					path: cloudWorkspaceRepositories.path,
					primaryRepositoryId: environments.primaryRepositoryId,
				})
				.from(cloudWorkspaceRepositories)
				.innerJoin(
					cloudWorkspaces,
					eq(cloudWorkspaceRepositories.cloudWorkspaceId, cloudWorkspaces.id),
				)
				.innerJoin(
					environments,
					eq(cloudWorkspaces.environmentId, environments.id),
				)
				.innerJoin(
					githubRepositories,
					eq(cloudWorkspaceRepositories.repositoryId, githubRepositories.id),
				)
				.where(
					and(
						eq(cloudWorkspaces.organizationId, input.organizationId),
						visibleTo(ctx.principal.userId),
					),
				)
				.orderBy(asc(githubRepositories.fullName));
			const primaryByWorkspace = new Map<string, string>();
			for (const workspaceId of new Set(rows.map((r) => r.cloudWorkspaceId))) {
				const own = rows.filter((r) => r.cloudWorkspaceId === workspaceId);
				const primary = primaryRepository(
					own.map((r) => ({ id: r.repositoryId, fullName: r.fullName })),
					own[0]?.primaryRepositoryId,
				);
				if (primary) primaryByWorkspace.set(workspaceId, primary.id);
			}
			return rows.map(({ primaryRepositoryId: _primary, ...row }) => ({
				...row,
				primary:
					primaryByWorkspace.get(row.cloudWorkspaceId) === row.repositoryId,
			}));
		}),

	pullRequests: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				archived: z.boolean().default(false),
			}),
		)
		.query(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			await assertCloudAccess(ctx, input.organizationId);
			return listPullRequests(
				input.organizationId,
				ctx.principal.userId,
				input.archived,
			);
		}),

	machineSizes: personProcedure
		.input(z.object({ organizationId: z.string().uuid() }))
		.query(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			const { sizes, defaultSize } = await organizationMachineSizes(
				input.organizationId,
			);
			return {
				defaultSize,
				sizes: sizes.map((name) => ({ name, ...machineSpec(name) })),
			};
		}),

	/** The modes `create` can launch an agent in; every agent a cloud workspace runs without `agent`. */
	agentModes: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				agent: z.string().min(1).optional(),
			}),
		)
		.output(cloudAgentModesOutputSchema)
		.query(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			return cloudAgentModes(
				input.agent,
				await acpChatEnabled(ctx.principal.userId),
			);
		}),

	listBranches: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				repositoryId: z.string().uuid(),
				query: z.string().max(200).optional(),
				/** Fail when GitHub cannot be read. Released mobile builds omit it and need the default branch. */
				checkAccess: z.boolean().optional(),
			}),
		)
		.query(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			await assertCloudAccess(ctx, input.organizationId);
			const [repo] = await loadRepositories({
				organizationId: input.organizationId,
				repositoryIds: [input.repositoryId],
			}).catch(() => []);
			const page = repo ? await listRemoteBranches(repo, input.query) : null;
			if (page) return page;
			if (input.checkAccess) {
				throw userError({
					code: "BAD_GATEWAY",
					message: "The Paradev GitHub app could not read your repositories.",
					i18nKey: "serverError.integration.githubRepositoriesUnavailable",
				});
			}
			return { defaultBranch: repo?.defaultBranch ?? null, items: [] };
		}),

	/** See {@link startCloudWorkspace}. */
	create: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				/** The caller's own id, so it can open the workspace before this returns. */
				id: z.string().uuid().optional(),
				/** Omitted when the user didn't type one; then `prompt` names it. */
				name: z.string().min(1).max(200).optional(),
				prompt: z.string().max(CLOUD_AGENT_PROMPT_MAX_LENGTH).optional(),
				/** Omitted = the repo's default branch, resolved here — a client
				 * whose branch query hadn't answered must not guess "main". */
				branch: z.string().min(1).max(300).optional(),
				environmentId: z.string().uuid(),
				/**
				 * A built-in agent to launch on first boot with `prompt`. Absent
				 * means the workspace comes up idle.
				 */
				agent: z.string().min(1).optional(),
				model: z.string().min(1).optional(),
				effort: z.string().min(1).optional(),
				mode: z.string().min(1).optional(),
				/** The terminal id the agent launches under, so the caller can open its pane by that id. */
				agentTerminalId: z.string().uuid().optional(),
				/** The chat session id a chat launch takes when it is free, so the caller can open the chat by that id. */
				agentSessionId: z.string().uuid().optional(),
				/**
				 * Cloud uploads to hand the agent with `prompt`. The box pulls the
				 * bytes once it is up; the same cap `attachments.importFromCloud`
				 * takes, since that is what runs in there.
				 */
				attachmentFileIds: z
					.array(z.string().uuid())
					.max(MAX_ATTACHMENTS)
					.optional(),
				/** What the person typed, kept as the workspace's prompt; `prompt` may carry built context. */
				typedPrompt: z.string().max(20000).optional(),
				/** Tasks the composer linked; each must be in this organization. */
				taskIds: z.array(z.string().uuid()).max(10).optional(),
				/** A size the organization offers (see `machineSizes`); omitted = the environment's size, else the organization's default. */
				machineSize: z.enum(MACHINE_SIZES).optional(),
				/** The caller's own tags, as `setTags` files them. */
				tags: workspaceTagsInputSchema.optional(),
				/**
				 * A workspace that moves into the new one, in place of an agent:
				 * the move `workspaceMove.begin` recorded. The new workspace starts
				 * from `branch`, and these chats move once its host answers. Their
				 * history and session bundles must be in `chatHistory` first;
				 * `workspaceMove.latest` tracks the move.
				 */
				move: z
					.object({
						workspaceMoveId: z.string().uuid(),
						chatSessionIds: z
							.array(z.string().uuid())
							.max(MAX_MOVED_CHATS)
							.default([]),
					})
					.optional(),
				/** The onboarding modal sent this create when it finished. Analytics only. */
				fromOnboarding: z.boolean().optional(),
				/** The code project picked on the client, not the task project. Analytics only. */
				analyticsProjectId: z.string().min(1).max(200).optional(),
			}),
		)
		.output(createCloudWorkspaceOutputSchema)
		.mutation(async ({ ctx, input }) => {
			await assertMember(ctx, input.organizationId);
			const activation = cloudActivationTracking(ctx, {
				userId: ctx.principal.userId,
				organizationId: input.organizationId,
				fromOnboarding: input.fromOnboarding === true,
				move: !!input.move,
			});
			await assertCloudAccess(ctx, input.organizationId).catch(
				activation.failed,
			);
			if (input.move && input.agent) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "A workspace a chat moves into starts no agent of its own",
				});
			}
			if (input.move && !input.branch) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "A workspace that moves starts from its snapshot branch",
				});
			}
			if (input.move && ctx.sandboxCaller) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "A cloud workspace cannot move chats",
				});
			}
			if (input.agent && !isCloudAgentId(input.agent)) {
				// Only the built-in presets exist inside a sandbox; the clients offer
				// nothing else, so this is a developer error, not a user one.
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Unknown agent "${input.agent}"`,
				});
			}

			let skippedChats: SkippedChat[] = [];
			const row = await startCloudWorkspace({
				id: input.id,
				organizationId: input.organizationId,
				userId: ctx.principal.userId,
				environmentId: input.environmentId,
				name: input.name,
				prompt: input.prompt,
				branch: input.branch,
				typedPrompt: input.typedPrompt,
				taskIds: input.taskIds,
				attachmentFileIds: input.attachmentFileIds,
				machineSize: input.machineSize,
				tags: input.tags,
				chat: !!input.agent && (await acpChatEnabled(ctx.principal.userId)),
				...(input.agent
					? {
							launch: {
								agent: input.agent,
								prompt: input.prompt ?? "",
								model: input.model,
								effort: input.effort,
								mode: input.mode,
								attachmentFileIds: input.attachmentFileIds,
								terminalId: input.agentTerminalId,
								sessionId: input.agentSessionId,
							},
						}
					: {}),
				...(input.move
					? {
							beforeProvision: async (workspaceId: string) => {
								const move = input.move as NonNullable<typeof input.move>;
								const attached = await attachWorkspaceMove({
									workspaceMoveId: move.workspaceMoveId,
									toWorkspaceId: workspaceId,
									branch: input.branch as string,
									chatSessionIds: move.chatSessionIds,
									organizationId: input.organizationId,
									userId: ctx.principal.userId,
								}).catch(async (error: unknown) => {
									// An attach that landed before its reply was lost would block the workspace's next move.
									await failChatMovesTo(
										{
											id: workspaceId,
											organizationId: input.organizationId,
											providerSandboxId: sandboxNameFor(workspaceId),
										},
										"The cloud workspace could not start",
									).catch((failError: unknown) =>
										console.error(
											`[cloud-workspace] could not end the move into ${workspaceId}`,
											failError,
										),
									);
									throw error;
								});
								skippedChats = attached.skipped;
							},
						}
					: {}),
			}).catch(activation.failed);
			void activation.created(row, {
				agent: input.agent ?? null,
				projectId: input.analyticsProjectId ?? null,
			});
			// Shaped like a `list` row: clients seed the list with it.
			const creator = await db.query.users.findFirst({
				where: eq(users.id, ctx.principal.userId),
				columns: { id: true, name: true, image: true },
			});
			return {
				...withClientStatus(ctx.client, row),
				createdBy: creator
					? { userId: creator.id, name: creator.name, image: creator.image }
					: null,
				presence: NO_PRESENCE,
				tags: input.tags ?? [],
				skippedChats,
				// Only for a caller that opens the workspace by its own id: anyone else would print a host bearer.
				...(input.id
					? {
							ticket: await mintSandboxGateAccess({
								workspaceId: row.id,
								userId: ctx.principal.userId,
								port: HOST_SERVICE_PORT,
							}),
						}
					: {}),
			};
		}),

	/**
	 * The workspace's name lives here, not on the sandbox. A cloud workspace
	 * is created, named and listed by this API; the row inside the sandbox
	 * exists only so host-service has something to serve panes against.
	 */
	rename: personProcedure
		.input(
			z.object({ id: z.string().uuid(), name: z.string().min(1).max(200) }),
		)
		.output(cloudWorkspaceOutputSchema)
		.mutation(async ({ ctx, input }) => {
			const row = await loadVisibleWorkspace(ctx, input.id);
			const [renamed] = await db
				.update(cloudWorkspaces)
				.set({ name: input.name })
				.where(eq(cloudWorkspaces.id, input.id))
				.returning();
			if (input.name !== row.name) {
				await recordCloudWorkspaceActivity(
					db,
					row.id,
					{ kind: "user", userId: ctx.principal.userId },
					{ fromName: row.name, toName: input.name },
				);
			}
			nudge(row.organizationId, "cloud_workspaces");
			return withClientStatus(ctx.client, renamed ?? row);
		}),

	/**
	 * Replaces the caller's tag set on a workspace — the sidebar's folder
	 * membership, the same contract as host-service `workspace.update`. Tags
	 * are personal, so anyone who can see the workspace may file it, and only
	 * their own rows move.
	 */
	setTags: personProcedure
		.input(z.object({ id: z.string().uuid(), tags: workspaceTagsInputSchema }))
		.output(setCloudWorkspaceTagsOutputSchema)
		.mutation(async ({ ctx, input }) => {
			const row = await loadVisibleWorkspace(ctx, input.id);
			await dbWs.transaction(async (tx) => {
				// One replace-set write at a time per (workspace, user): two
				// that overlap would each delete past the other's insert and
				// leave the union of both sets.
				await tx.execute(
					sql`select pg_advisory_xact_lock(hashtext(${`${row.id}:${ctx.principal.userId}`}))`,
				);
				await tx
					.delete(cloudWorkspaceTags)
					.where(
						and(
							eq(cloudWorkspaceTags.cloudWorkspaceId, row.id),
							eq(cloudWorkspaceTags.createdByUserId, ctx.principal.userId),
						),
					);
				if (input.tags.length > 0) {
					await tx.insert(cloudWorkspaceTags).values(
						input.tags.map((tag) => ({
							cloudWorkspaceId: row.id,
							tag,
							createdByUserId: ctx.principal.userId,
						})),
					);
				}
			});
			// Tags are personal, but the caller's other windows learn of the
			// change only through the organization channel.
			nudge(row.organizationId, "cloud_workspaces");
			return { ...withClientStatus(ctx.client, row), tags: input.tags };
		}),

	/**
	 * Checks org membership, then mints the tickets for this workspace's ports.
	 *
	 * This is the *only* gate. A sandbox's ports are public URLs; the gate
	 * Worker admits a request by ticket and presents the host secret to the
	 * box, so whoever holds an unexpired ticket has terminals, git, files and
	 * the desktop. Hence the checks running before anything is minted.
	 *
	 * `wake` is the difference between addressing a workspace and using it: a
	 * client keeps a live address for everything it lists, and that must not
	 * keep every sandbox running. Only the open workspace asks to be woken,
	 * which replaces a stopped box on its drive, re-applies the credential rules,
	 * extends a running session, and pushes the managed environment again.
	 */
	access: personProcedure
		.input(
			z.object({ id: z.string().uuid(), wake: z.boolean().default(false) }),
		)
		.mutation(({ ctx, input }) => {
			const grant = async () => {
				const row = await loadReadyWorkspace(ctx, input.id);
				if (input.wake) {
					logControl(
						"wake.requested",
						{
							cloudWorkspaceId: row.id,
							organizationId: row.organizationId,
							caller: "cloudWorkspace.access",
						},
						{
							"workspace.status": row.status,
							"user.id": ctx.principal.userId,
							"client.product": ctx.client?.product ?? "unknown",
							"client.version": ctx.client?.version ?? "unknown",
						},
					);
				}
				const caller = "cloudWorkspace.access";
				const address = await (input.wake
					? wakeCloudWorkspace(row, { caller }).then((woken) => ({
							...woken,
							running: true,
						}))
					: readBox(row).then((box) => ({
							...box,
							agentsToRestart: [],
							agentCredentialsChanged: false,
						}))
				).catch(toUserError);
				const host = await mintSandboxGateAccess({
					workspaceId: row.id,
					userId: ctx.principal.userId,
					port: HOST_SERVICE_PORT,
					target: address.hostTarget,
				});
				return {
					url: host.url,
					token: host.token,
					expiresAt: host.expiresAt,
					running: address.running,
					agentsToRestart: address.agentsToRestart,
					agentCredentialsChanged: address.agentCredentialsChanged,
					// The display is served by host-service too: same address, same
					// ticket. The sandbox's own desktop port is not published.
					desktop: { url: host.url, token: host.token },
				};
			};
			return input.wake ? grant() : limitAddress(grant);
		}),

	/**
	 * Hands the creator's current sign-ins to a running box in place: the
	 * firewall rules, login files and managed environment, without a restart.
	 * Agents started before it keep the sign-in they started with.
	 */
	applySignIns: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const row = await loadReadyWorkspace(ctx, input.id);
			const woken = await wakeCloudWorkspace(row, {
				adoptSignIns: true,
				caller: "cloudWorkspace.applySignIns",
			});
			return { applied: woken !== null };
		}),

	/** Who forwarded which of the workspace's ports to which local port, for `superset ports`. */
	forwards: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.query(async ({ ctx, input }) => {
			// A box reads its own workspace's forwards, not every one its creator can open.
			if (ctx.sandboxCaller && ctx.sandboxCaller.workspaceId !== input.id) {
				throw new TRPCError({ code: "NOT_FOUND", message: "Not found" });
			}
			const row = await loadVisibleWorkspace(ctx, input.id);
			try {
				return {
					forwards: await readWorkspaceForwards(row.organizationId, row.id),
				};
			} catch (error) {
				throw new TRPCError({
					code: "SERVICE_UNAVAILABLE",
					message: "Forwarded ports can't be read right now",
					cause: error,
				});
			}
		}),

	/** Ends every terminal and agent on the box so they start again with the current agent sign-ins. */
	restart: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const row = await loadReadyWorkspace(ctx, input.id);
			await restartCloudWorkspace(row, "cloudWorkspace.restart").catch(
				toUserError,
			);
			return { restarted: true };
		}),

	/**
	 * Sets the size the box runs at. A running box restarts at the new size,
	 * which ends every process on it; a stopped one resizes on its next wake.
	 */
	setMachineSize: personProcedure
		.input(
			z.object({
				id: z.string().uuid(),
				machineSize: z.enum(MACHINE_SIZES),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const row = await loadReadyWorkspace(ctx, input.id);
			const size = await resolveMachineSize(
				row.organizationId,
				input.machineSize,
			);
			if (!size) throw machineSizeNotAvailable(input.machineSize);
			await assertMayBoot(row.organizationId, size.vcpus);
			const [updated] = await db
				.update(cloudWorkspaces)
				.set({ machineSize: size.name })
				.where(eq(cloudWorkspaces.id, row.id))
				.returning();
			nudge(row.organizationId, "cloud_workspaces");
			const resized = updated ?? { ...row, machineSize: size.name };
			const caller = "cloudWorkspace.setMachineSize";
			let box = await readBox(resized).catch(toUserError);
			const restarted = box.running && box.vcpus !== size.vcpus;
			if (restarted) {
				await restartCloudWorkspace(resized, caller).catch(toUserError);
				box = await readBox(await loadReadyWorkspace(ctx, input.id)).catch(
					toUserError,
				);
			}
			return {
				id: row.id,
				machineSize: size.name,
				vcpus: size.vcpus,
				running: box.running,
				restarted,
				/** What the box runs at now; differs from `vcpus` until it boots again. */
				boxVcpus: box.vcpus ?? null,
			};
		}),

	/** Stops the sandbox so it costs storage only; the next `access` with `wake` boots it again. */
	sleep: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const row = await loadReadyWorkspace(ctx, input.id);
			const { running } = await readBox(row).catch(toUserError);
			if (running) {
				const stopped = await stopAndSnapshot(row.providerSandboxId, {
					waitForSnapshot: false,
				});
				await recordBoxStopped(
					{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
					{
						sessionId: stopped.sessionId ?? row.sandboxSessionId,
						reason: "user",
						box: row.providerSandboxId,
					},
					{ sent: true },
				);
				await queueSettleWorkspace(row.id);
			}
			return { stopped: running };
		}),

	/**
	 * A ticket for host-service in this workspace's sandbox at its last known
	 * address, without asking the provider. For callers that reach the box
	 * right away (CLI, MCP, SDK): a stopped sandbox, or one a wake replaced,
	 * does not answer it, and they then ask `access` with `wake`,
	 * which also records the current address.
	 */
	/**
	 * Asks an agent in the box to write the workspace's description; it saves it
	 * with `paradev workspaces description set`, which lands as `setDescription`.
	 */
	generateDescription: personProcedure
		.input(
			z.object({
				id: z.string().uuid(),
				agent: z.string().refine(isCloudAgentId).default("claude"),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const row = await loadReadyWorkspace(ctx, input.id);
			const address = await wakeCloudWorkspace(row, {
				caller: "cloudWorkspace.generateDescription",
			}).catch(toUserError);
			const host = await mintSandboxGateAccess({
				workspaceId: row.id,
				userId: ctx.principal.userId,
				port: HOST_SERVICE_PORT,
				target: address.hostTarget,
			});
			await hostServiceMutation(
				{
					baseUrl: host.url,
					headers: { authorization: `Bearer ${host.token}` },
					timeoutMs: 60_000,
				},
				"agents.run",
				{ workspaceId: row.id, agent: input.agent, prompt: DESCRIPTION_PROMPT },
			);
			return { requestedAt: new Date(), previous: row.description };
		}),

	hostTicket: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const row = await loadReadyWorkspace(ctx, input.id);
			const target =
				row.sandboxUrl ??
				(await describeSandbox(row.providerSandboxId))?.hostTarget;
			if (!target) throw new SandboxUnavailableError(row.providerSandboxId);
			const host = await mintSandboxGateAccess({
				workspaceId: row.id,
				userId: ctx.principal.userId,
				port: HOST_SERVICE_PORT,
				target,
			});
			return { url: host.url, token: host.token, expiresAt: host.expiresAt };
		}),

	/**
	 * A ticket per workspace the caller may open, from any state but archived
	 * or failed. No provider call and no wake: a ticket without a
	 * target makes the gate look the address up, and wait for a box being made.
	 */
	tickets: personProcedure
		.input(z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }))
		.mutation(async ({ ctx, input }) => {
			const rows = await db.query.cloudWorkspaces.findMany({
				where: and(
					inArray(cloudWorkspaces.id, input.ids),
					notInArray(cloudWorkspaces.status, ["archived", "failed"]),
				),
			});
			const openable = new Set<string>();
			for (const organizationId of new Set(
				rows.map((row) => row.organizationId),
			)) {
				if (
					(await isMember(ctx, organizationId)) &&
					(await cloudAccess(ctx, organizationId)).enabled
				) {
					openable.add(organizationId);
				}
			}
			const tickets = [];
			for (const row of rows) {
				if (
					!openable.has(row.organizationId) ||
					!(await canOpenWorkspace(row, ctx.principal.userId))
				) {
					continue;
				}
				const host = await mintSandboxGateAccess({
					workspaceId: row.id,
					userId: ctx.principal.userId,
					port: HOST_SERVICE_PORT,
					target: row.sandboxUrl ?? undefined,
				});
				tickets.push({ id: row.id, ...host });
			}
			return { tickets };
		}),

	setVisibility: personProcedure
		.input(
			z.object({
				id: z.string().uuid(),
				visibility: cloudWorkspaceVisibilityEnum,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const row = await loadVisibleWorkspace(ctx, input.id);
			if (row.createdByUserId !== ctx.principal.userId) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Only the creator can change who sees a cloud workspace",
				});
			}
			await db
				.update(cloudWorkspaces)
				.set({ visibility: input.visibility })
				.where(eq(cloudWorkspaces.id, input.id));
			if (input.visibility !== row.visibility) {
				await recordCloudWorkspaceActivity(
					db,
					row.id,
					{ kind: "user", userId: ctx.principal.userId },
					{ fromVisibility: row.visibility, toVisibility: input.visibility },
				);
			}
			if (input.visibility !== row.visibility) {
				pushWorkspaceAccess(row.organizationId, row.id);
			}
			nudge(row.organizationId, "cloud_workspaces");
			return { visibility: input.visibility };
		}),

	delete: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const row = await db.query.cloudWorkspaces.findFirst({
				where: eq(cloudWorkspaces.id, input.id),
			});
			if (!row) return { deleted: false };
			await assertMember(ctx, row.organizationId);
			await assertCloudAccess(ctx, row.organizationId);
			if (!(await canOpenWorkspace(row, ctx.principal.userId))) {
				return { deleted: false };
			}

			if (row.createdByUserId !== ctx.principal.userId)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Only the creator can archive a cloud workspace",
				});
			await archiveCloudWorkspace(
				row,
				{ kind: "user", userId: ctx.principal.userId },
				"user",
			);
			nudge(row.organizationId, "cloud_workspaces");
			return { deleted: true };
		}),

	unarchive: personProcedure
		.input(z.object({ id: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			let row = await loadVisibleWorkspace(ctx, input.id);
			if (row.createdByUserId !== ctx.principal.userId)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Only the creator can restore a cloud workspace",
				});
			const onDrive =
				row.status === "archived" &&
				row.provider === "vercel" &&
				Boolean(row.workspaceDrive);
			if (onDrive && !row.sandboxSessionId) {
				const current = await withProvisionLock(row.id, () =>
					loadVisibleWorkspace(ctx, input.id),
				);
				if (
					current.status !== "archived" ||
					current.providerSandboxId !== row.providerSandboxId
				)
					return { unarchived: false };
				row = current;
			}
			const box = onDrive ? await describeSandbox(row.providerSandboxId) : null;
			if (box?.session.state === "starting") throw stillStarting();
			if (row.status === "archived" && !box) {
				const environment = await db.query.environments.findFirst({
					columns: { version: true },
					where: eq(environments.id, row.environmentId),
				});
				if (environment) assertEnvironmentHasDrives(environment);
			}
			const providerSandboxId = nextSandboxNameFor(row.id);
			const revived = box
				? await transitionCloudWorkspace({
						id: row.id,
						from: ["archived"],
						box: row.providerSandboxId,
						to: box.session.state === "running" ? "awake" : "asleep",
						set:
							box.session.state === "running"
								? {
										sandboxUrl: box.hostTarget,
										sandboxExpiresAt: box.session.endsAt,
										sandboxSessionId: box.session.id,
										deletedAt: null,
									}
								: { deletedAt: null },
					})
				: await transitionCloudWorkspace({
						id: row.id,
						from: ["archived"],
						box: row.providerSandboxId,
						to: "provisioning",
						set: {
							provider: "vercel",
							providerSandboxId,
							sandboxSessionId: null,
							sandboxExpiresAt: null,
							sandboxUrl: null,
							deletedAt: null,
						},
					});
			if (!revived) return { unarchived: false };
			await recordCloudWorkspaceActivity(
				db,
				row.id,
				{ kind: "user", userId: ctx.principal.userId },
				{ event: "unarchived" },
			);
			nudge(row.organizationId, "cloud_workspaces");
			if (box?.session.endsAt) await queueWatch(row.id, box.session.endsAt);
			if (box) {
				await queueChatMovesTo(row.id).catch((error) =>
					console.error(
						`[cloud-workspace] could not start the chat moving into ${row.id}`,
						error,
					),
				);
			} else {
				queueProvision({ cloudWorkspaceId: row.id, providerSandboxId });
			}
			return { unarchived: true };
		}),
} satisfies TRPCRouterRecord;
