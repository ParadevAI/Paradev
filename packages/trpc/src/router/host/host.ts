import { mintUserJwt } from "@superset/auth/server";
import { db, dbWs } from "@superset/db/client";
import { members, users, v2Hosts, v2UsersHosts } from "@superset/db/schema";
import { HOST_ICON_NAMES } from "@superset/shared/host-appearance";
import { parseHostRoutingKey } from "@superset/shared/host-routing";
import { HOST_INSTALL_SOURCES } from "@superset/shared/host-version";
import type { TRPCRouterRecord } from "@trpc/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../env";
import { emitAppFirstOpened } from "../../lib/activation-events";
import { organizationPlan } from "../../lib/billing/plan";
import { isMember } from "../../lib/cloud-guards";
import { nudge } from "../../lib/realtime";
import { fetchRelayPresence } from "../../lib/relay-presence";
import { personProcedure, userError } from "../../trpc";
import { decideCloudWorkspaceAccess } from "./cloud-workspace-access";
import { findHostForCloudWorkspace } from "./findHostForCloudWorkspace";
import { withPresence } from "./host-presence";
import { registerHost } from "./registration";
import {
	authorizeHostUpdate,
	hostUpdateAuthorizationSchema,
} from "./update-access";

// Registering a first host means the app is installed and running, so it
// also marks the user as first-opened for the activation automation.
async function emitFirstHostEvent(userId: string) {
	try {
		const [hostCount] = await db
			.select({ value: count() })
			.from(v2Hosts)
			.where(eq(v2Hosts.createdByUserId, userId));
		if (hostCount?.value !== 1) return;

		const user = await db.query.users.findFirst({
			columns: { email: true, createdAt: true },
			where: eq(users.id, userId),
		});
		if (!user) return;
		await emitAppFirstOpened(user, userId, "host.ensure");
	} catch (error) {
		console.error(
			`[host.ensure] Failed to emit first-open event for ${userId}:`,
			error,
		);
	}
}

async function isHostOwner(
	organizationId: string,
	machineId: string,
	userId: string,
	database: Pick<typeof db, "select"> = db,
): Promise<boolean> {
	const [owner] = await database
		.select({ hostId: v2UsersHosts.hostId })
		.from(v2UsersHosts)
		.innerJoin(
			members,
			and(
				eq(members.organizationId, v2UsersHosts.organizationId),
				eq(members.userId, v2UsersHosts.userId),
			),
		)
		.where(
			and(
				eq(v2UsersHosts.organizationId, organizationId),
				eq(v2UsersHosts.hostId, machineId),
				eq(v2UsersHosts.userId, userId),
				eq(v2UsersHosts.role, "owner"),
			),
		)
		.limit(1);
	return !!owner;
}

export const hostRouter = {
	/**
	 * The relay every client and host of this user must use. Answered here so
	 * the desktop, its host-service, the CLI and the web app all read one
	 * value instead of resolving it separately and landing on different relays.
	 */
	relayEndpoint: personProcedure.query(() => {
		return { url: env.RELAY_URL };
	}),

	list: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				// False: rows only, for clients that read presence from the relay.
				presence: z.boolean().optional(),
			}),
		)
		.query(async ({ ctx, input }) => {
			if (!(await isMember(ctx, input.organizationId))) {
				throw userError({
					code: "FORBIDDEN",
					message: "Not a member of this organization",
					i18nKey: "serverError.host.notAMemberOfThisOrganization",
				});
			}

			const rows = await db
				.select({
					machineId: v2Hosts.machineId,
					name: v2Hosts.name,
					wakeCommand: v2Hosts.wakeCommand,
					organizationId: v2Hosts.organizationId,
					version: v2Hosts.version,
					platform: v2Hosts.platform,
					installSource: v2Hosts.installSource,
					allowCloudWorkspaces: v2Hosts.allowCloudWorkspaces,
				})
				.from(v2Hosts)
				.innerJoin(
					v2UsersHosts,
					and(
						eq(v2UsersHosts.organizationId, v2Hosts.organizationId),
						eq(v2UsersHosts.hostId, v2Hosts.machineId),
					),
				)
				.where(
					and(
						eq(v2Hosts.organizationId, input.organizationId),
						eq(v2UsersHosts.userId, ctx.principal.userId),
					),
				);

			const readPresence = async (routingKeys: string[]) => {
				// A cloud workspace or an API key sends no bearer the relay accepts.
				const bearer =
					ctx.headers.get("authorization")?.slice("Bearer ".length) ||
					(await mintUserJwt({
						userId: ctx.principal.userId,
						organizationIds: [input.organizationId],
						scope: "automation-presence",
						ttlSeconds: 60,
					}));
				return fetchRelayPresence(env.RELAY_URL, bearer, routingKeys);
			};
			const hosts = await withPresence(
				rows,
				input.presence === false ? null : readPresence,
			);

			return hosts.map((row) => ({
				id: row.machineId,
				name: row.name,
				online: row.online,
				wakeCommand: row.wakeCommand,
				organizationId: row.organizationId,
				version: row.version,
				platform: row.platform,
				installSource: row.installSource,
				allowCloudWorkspaces: row.allowCloudWorkspaces,
			}));
		}),

	ensure: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				machineId: z.string().min(1),
				name: z.string().min(1),
				// The build serving this host. A host-service reports these once
				// per process, at registration; a restart re-registers, so they
				// stay exact without any heartbeat. Optional so host-services that
				// predate the fields keep registering.
				version: z.string().min(1).max(64).optional(),
				platform: z.string().min(1).max(32).optional(),
				installSource: z.enum(HOST_INSTALL_SOURCES).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			if (!(await isMember(ctx, input.organizationId))) {
				throw userError({
					code: "FORBIDDEN",
					message: "Not a member of this organization",
					i18nKey: "serverError.host.notAMemberOfThisOrganization",
				});
			}

			const scope = and(
				eq(v2Hosts.organizationId, input.organizationId),
				eq(v2Hosts.machineId, input.machineId),
			);
			const { host, inserted } = await dbWs.transaction(async (tx) =>
				registerHost(input, {
					insert: async () =>
						(
							await tx
								.insert(v2Hosts)
								.values({ ...input, createdByUserId: ctx.principal.userId })
								.onConflictDoNothing({
									target: [v2Hosts.organizationId, v2Hosts.machineId],
								})
								.returning()
						)[0],
					grantOwner: async () => {
						await tx
							.insert(v2UsersHosts)
							.values({
								organizationId: input.organizationId,
								userId: ctx.principal.userId,
								hostId: input.machineId,
								role: "owner",
							})
							.onConflictDoNothing();
					},
					isOwner: () =>
						isHostOwner(
							input.organizationId,
							input.machineId,
							ctx.principal.userId,
							tx,
						),
					update: async (metadata) =>
						(
							await tx.update(v2Hosts).set(metadata).where(scope).returning()
						)[0],
					read: () => tx.query.v2Hosts.findFirst({ where: scope }),
				}),
			);

			if (!host) {
				throw userError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to ensure host",
					i18nKey: "serverError.host.failedToEnsureHost",
				});
			}

			if (inserted) {
				await emitFirstHostEvent(ctx.principal.userId);
			}
			nudge(input.organizationId, "hosts");
			return {
				organizationId: host.organizationId,
				machineId: host.machineId,
				name: host.name,
				wakeCommand: host.wakeCommand,
				version: host.version,
				platform: host.platform,
				installSource: host.installSource,
				allowCloudWorkspaces: host.allowCloudWorkspaces,
				createdByUserId: host.createdByUserId,
				createdAt: host.createdAt,
				updatedAt: host.updatedAt,
			};
		}),

	// The host uses its own owner credential to check the relay-authenticated
	// requester. Neither organization membership nor a claimed machine id is enough.
	authorizeUpdate: personProcedure
		.input(hostUpdateAuthorizationSchema)
		.query(async ({ ctx, input }) =>
			authorizeHostUpdate(
				{
					userId: ctx.principal.userId,
					isMember: await isMember(ctx, input.organizationId),
				},
				input,
				isHostOwner,
			),
		),

	checkAccess: personProcedure
		.input(z.object({ hostId: z.string().min(1) }))
		.query(async ({ ctx, input }) => {
			const parsed = parseHostRoutingKey(input.hostId);
			if (!parsed) return { allowed: false, paidPlan: false };
			if (!(await isMember(ctx, parsed.organizationId))) {
				return { allowed: false, paidPlan: false };
			}
			const [row] = await db
				.select({ hostId: v2UsersHosts.hostId })
				.from(v2UsersHosts)
				.where(
					and(
						eq(v2UsersHosts.userId, ctx.principal.userId),
						eq(v2UsersHosts.organizationId, parsed.organizationId),
						eq(v2UsersHosts.hostId, parsed.machineId),
					),
				)
				.limit(1);

			const allowed = !!row;
			const paidPlan =
				allowed && (await organizationPlan(parsed.organizationId)) !== "free";
			return { allowed, paidPlan };
		}),

	// Called by the relay with the box's firewall-added credential.
	cloudWorkspaceAccess: personProcedure
		.input(z.object({ hostId: z.string().min(1) }))
		.query(({ ctx, input }) =>
			decideCloudWorkspaceAccess(
				ctx.sandboxCaller,
				input.hostId,
				findHostForCloudWorkspace,
			),
		),

	setWakeCommand: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				machineId: z.string().min(1),
				// The command to run to wake this host; null clears it.
				wakeCommand: z.string().trim().min(1).nullable(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			if (!(await isMember(ctx, input.organizationId))) {
				throw userError({
					code: "FORBIDDEN",
					message: "No access to this host",
					i18nKey: "serverError.host.noAccessToThisHost",
				});
			}

			// Owner-only: the wake command is shared and executed locally by any
			// member who runs `hosts wake`, so only the owner may set it.
			const access = await db.query.v2UsersHosts.findFirst({
				where: and(
					eq(v2UsersHosts.userId, ctx.principal.userId),
					eq(v2UsersHosts.organizationId, input.organizationId),
					eq(v2UsersHosts.hostId, input.machineId),
				),
				columns: { role: true },
			});
			if (!access || access.role !== "owner") {
				throw userError({
					code: "FORBIDDEN",
					message: "Only the host owner can set its wake command",
					i18nKey: "serverError.host.onlyTheHostOwnerCanSet",
				});
			}

			await db
				.update(v2Hosts)
				.set({ wakeCommand: input.wakeCommand })
				.where(
					and(
						eq(v2Hosts.organizationId, input.organizationId),
						eq(v2Hosts.machineId, input.machineId),
					),
				);
			return { success: true };
		}),

	// Never add to SANDBOX_ALLOWED_PROCEDURES: a box must not open a host to itself.
	setCloudWorkspaceAccess: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				machineId: z.string().min(1),
				allowed: z.boolean(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			if (!(await isMember(ctx, input.organizationId))) {
				throw userError({
					code: "FORBIDDEN",
					message: "No access to this host",
					i18nKey: "serverError.host.noAccessToThisHost",
				});
			}
			if (
				!(await isHostOwner(
					input.organizationId,
					input.machineId,
					ctx.principal.userId,
				))
			) {
				throw userError({
					code: "FORBIDDEN",
					message: "Only the host owner can let cloud workspaces reach it",
					i18nKey: "serverError.host.onlyTheHostOwnerCanAllowCloudWorkspaces",
				});
			}

			await db
				.update(v2Hosts)
				.set({ allowCloudWorkspaces: input.allowed })
				.where(
					and(
						eq(v2Hosts.organizationId, input.organizationId),
						eq(v2Hosts.machineId, input.machineId),
					),
				);
			nudge(input.organizationId, "hosts");
			return { allowed: input.allowed };
		}),

	setAppearance: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				machineId: z.string().min(1),
				icon: z.enum(HOST_ICON_NAMES).nullable(),
				color: z
					.string()
					.regex(/^#[0-9a-f]{6}$/i)
					.transform((value) => value.toLowerCase())
					.nullable(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			if (!(await isMember(ctx, input.organizationId))) {
				throw userError({
					code: "FORBIDDEN",
					message: "No access to this host",
					i18nKey: "serverError.host.noAccessToThisHost",
				});
			}
			if (
				!(await isHostOwner(
					input.organizationId,
					input.machineId,
					ctx.principal.userId,
				))
			) {
				throw userError({
					code: "FORBIDDEN",
					message: "Only the host owner can change its appearance",
					i18nKey: "serverError.host.onlyTheHostOwnerCanChangeItsAppearance",
				});
			}

			await db
				.update(v2Hosts)
				.set({ icon: input.icon, color: input.color })
				.where(
					and(
						eq(v2Hosts.organizationId, input.organizationId),
						eq(v2Hosts.machineId, input.machineId),
					),
				);
			nudge(input.organizationId, "hosts");
			return { icon: input.icon, color: input.color };
		}),
} satisfies TRPCRouterRecord;
