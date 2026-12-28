import { db } from "@superset/db/client";
import {
	connections,
	organizationPlugins,
	pluginInstalls,
	pluginMarketplaces,
} from "@superset/db/schema";
import {
	FIRST_PARTY_MANIFESTS,
	firstPartyManifest,
	isOrganizationMarketplace,
	organizationMarketplace,
	organizationPluginAccess,
} from "@superset/shared/plugins";
import type { TRPCError, TRPCRouterRecord } from "@trpc/server";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { userError } from "../../i18n-error";
import { AmbiguousConnectionError } from "../../lib/connectors/lookup";
import {
	accessiblePlugin,
	accessibleTo,
	ensureManagedInstalls,
	memberRole,
	organizationPluginIconUrl,
} from "../../lib/organization-plugins";
import { pluginActivationTracking } from "../../lib/plugin-activation";
import { createTRPCRouter, personProcedure } from "../../trpc";
import {
	requireActiveOrgId,
	requireActiveOrgMembership,
} from "../utils/active-org";
import {
	AmbiguousPluginError,
	accountOrOrganizationInstalls,
	installedConnectors,
	installRecord,
} from "./connections";
import {
	installConnector,
	type PluginManifest,
	pluginConnector,
	pluginNeedsConnection,
	supersetExtension,
} from "./manifest";
import { organizationPluginsRouter } from "./organization";
import { forgetUpstreamTools, resolveTarget } from "./proxy";
import { slack } from "./servers/slack/tools";
import { createSlackLinkPreviewLoader } from "./slack-link-preview";

const FIRST_PARTY = "superset";
const INSERTED = sql<boolean>`(xmax = 0)`;

async function installToAccount(
	ctx: Parameters<typeof requireActiveOrgId>[0],
	input: { name: string; marketplace?: string },
) {
	if (input.marketplace && isOrganizationMarketplace(input.marketplace)) {
		const organizationId = requireActiveOrgId(ctx);
		const role = await memberRole(ctx.session.user.id, organizationId);
		const plugin =
			input.marketplace === organizationMarketplace(organizationId)
				? await accessiblePlugin(organizationId, role, input.name, {
						offered: true,
					})
				: null;
		if (!plugin) {
			throw userError({
				code: "NOT_FOUND",
				message: `Unknown plugin "${input.name}"`,
				i18nKey: "serverError.plugins.unknownPlugin",
				params: { plugin: input.name },
			});
		}

		const manifest = plugin.manifest as PluginManifest;
		const [row] = await db
			.insert(pluginInstalls)
			.values({
				userId: ctx.session.user.id,
				organizationId,
				marketplace: input.marketplace,
				pluginName: plugin.name,
				version: plugin.version,
				manifest,
				organizationPluginId: plugin.id,
				enabled: true,
			})
			.onConflictDoUpdate({
				target: [
					pluginInstalls.userId,
					pluginInstalls.marketplace,
					pluginInstalls.pluginName,
				],
				set: {
					version: plugin.version,
					manifest,
					organizationPluginId: plugin.id,
				},
			})
			.returning({ id: pluginInstalls.id, inserted: INSERTED });

		return {
			id: row?.id,
			isUpdate: !row?.inserted,
			plugin: plugin.name,
			version: plugin.version,
			marketplace: input.marketplace,
			connector: pluginConnector(manifest) ?? null,
			needsConnection: pluginNeedsConnection(manifest),
		};
	}

	if (input.marketplace && input.marketplace !== FIRST_PARTY) {
		throw userError({
			code: "BAD_REQUEST",
			message: `Account install resolves "${FIRST_PARTY}" manifests only, so "${input.name}" from "${input.marketplace}" cannot be installed to your account yet. It stays installed on this machine.`,
			i18nKey: "serverError.plugins.marketplaceNotResolvable",
			params: { plugin: input.name, marketplace: input.marketplace },
		});
	}

	const manifest = firstPartyManifest(input.name);
	if (!manifest) {
		throw userError({
			code: "NOT_FOUND",
			message: `Unknown plugin "${input.name}"`,
			i18nKey: "serverError.plugins.unknownPlugin",
			params: { plugin: input.name },
		});
	}

	const [row] = await db
		.insert(pluginInstalls)
		.values({
			userId: ctx.session.user.id,
			organizationId: null,
			marketplace: FIRST_PARTY,
			pluginName: input.name,
			version: manifest.version,
			manifest,
			enabled: true,
		})
		.onConflictDoUpdate({
			target: [
				pluginInstalls.userId,
				pluginInstalls.marketplace,
				pluginInstalls.pluginName,
			],
			// An install over an existing row is an update, so it carries the
			// new manifest and leaves `enabled` alone: re-enabling here
			// would turn a plugin the user disabled back on behind them.
			set: { version: manifest.version, manifest },
		})
		.returning({ id: pluginInstalls.id, inserted: INSERTED });

	return {
		id: row?.id,
		isUpdate: !row?.inserted,
		plugin: input.name,
		version: manifest.version,
		marketplace: FIRST_PARTY,
		connector: pluginConnector(manifest) ?? null,
		needsConnection: pluginNeedsConnection(manifest),
	};
}

async function uninstallFromAccount(
	ctx: Parameters<typeof requireActiveOrgId>[0],
	input: { name: string; marketplace?: string },
) {
	const install = await installRecord(
		ctx.session.user.id,
		ctx.activeOrganizationId,
		input.name,
		input.marketplace,
	).catch(ambiguous);
	if (!install) throw notInstalled(input.name);

	const { id, marketplace } = install;

	const [uninstalled] = await db
		.select({
			manifest: pluginInstalls.manifest,
			marketplace: pluginInstalls.marketplace,
			pluginName: pluginInstalls.pluginName,
			organizationId: pluginInstalls.organizationId,
			policy: organizationPlugins.installPolicy,
		})
		.from(pluginInstalls)
		.leftJoin(
			organizationPlugins,
			eq(organizationPlugins.id, pluginInstalls.organizationPluginId),
		)
		.where(eq(pluginInstalls.id, id))
		.limit(1);

	if (uninstalled?.policy && uninstalled.organizationId) {
		const role = await memberRole(
			ctx.session.user.id,
			uninstalled.organizationId,
		);
		if (
			organizationPluginAccess(uninstalled.policy, role ?? "") === "installed"
		) {
			throw userError({
				code: "FORBIDDEN",
				message: `Your organization installs ${input.name} for you, so it cannot be uninstalled. You can disable it.`,
				i18nKey: "serverError.plugins.managedByOrganization",
				params: { plugin: input.name },
			});
		}
	}

	await db.delete(pluginInstalls).where(eq(pluginInstalls.id, id));

	const connector = uninstalled ? installConnector(uninstalled) : null;

	const stillShared =
		connector &&
		(
			await db
				.select({
					manifest: pluginInstalls.manifest,
					marketplace: pluginInstalls.marketplace,
					pluginName: pluginInstalls.pluginName,
				})
				.from(pluginInstalls)
				.where(eq(pluginInstalls.userId, ctx.session.user.id))
		).some((entry) => installConnector(entry) === connector);

	const disconnected =
		connector && !stillShared
			? await db
					.update(connections)
					.set({
						disconnectedAt: new Date(),
						disconnectReason: "plugin_uninstalled",
					})
					.where(
						and(
							eq(connections.connector, connector),
							eq(connections.ownerKind, "user"),
							eq(connections.connectedByUserId, ctx.session.user.id),
							isNull(connections.disconnectedAt),
						),
					)
					.returning({ id: connections.id })
			: [];

	for (const row of disconnected) forgetUpstreamTools(row.id);

	return {
		uninstalled: input.name,
		marketplace,
		disconnected: disconnected.length,
	};
}

function ambiguous(error: unknown): never {
	if (error instanceof AmbiguousPluginError) {
		throw userError({
			code: "CONFLICT",
			message: error.message,
			i18nKey: "serverError.plugins.ambiguousPlugin",
			params: { reason: error.message },
		});
	}
	if (error instanceof AmbiguousConnectionError) {
		throw userError({
			code: "CONFLICT",
			message: error.message,
			i18nKey: "serverError.plugins.ambiguousConnection",
			params: { connector: error.connector },
		});
	}
	throw error;
}

function accountLabels(
	held: { account: string | null; user: string | null }[],
): string[] {
	return held
		.map((connection) => connection.user ?? connection.account)
		.filter((account): account is string => account !== null);
}

function notInstalled(name: string): TRPCError {
	return userError({
		code: "NOT_FOUND",
		message: `Plugin "${name}" is not installed`,
		i18nKey: "serverError.plugins.notInstalled",
		params: { plugin: name },
	});
}

function describe(
	manifest: PluginManifest & {
		skills?: { name: string; description: string }[];
	},
	marketplace: string,
	iconUrl: string | null,
) {
	const extension = supersetExtension(manifest);
	return {
		name: manifest.name,
		version: manifest.version,
		description: manifest.description ?? "",
		marketplace,
		displayName: extension?.interface?.displayName ?? manifest.name,
		category: extension?.interface?.category ?? "Developer tools",
		icon: extension?.interface?.icon,
		iconUrl,
		connector: pluginConnector(manifest) ?? null,
		mcpUrl: extension?.mcp?.url ?? null,
		skills: manifest.skills ?? [],
		homepage: (manifest as { homepage?: string }).homepage ?? null,
		author: (manifest as { author?: { name?: string } }).author?.name ?? null,
		license: (manifest as { license?: string }).license ?? null,
	};
}

const marketplacesRouter = {
	list: personProcedure.query(async ({ ctx }) => {
		const rows = await db
			.select()
			.from(pluginMarketplaces)
			.where(eq(pluginMarketplaces.userId, ctx.session.user.id))
			.orderBy(asc(pluginMarketplaces.name));

		return [
			{
				name: FIRST_PARTY,
				builtin: true as const,
				sourceKind: "builtin",
				plugins: Object.keys(FIRST_PARTY_MANIFESTS).length,
				repo: null,
				ref: null,
				path: null,
				addedAt: null as Date | null,
			},
			...rows
				.filter((row) => row.name !== FIRST_PARTY)
				.map((row) => ({
					name: row.name,
					builtin: false as const,
					sourceKind: row.sourceKind,
					plugins: null,
					repo: row.repo,
					ref: row.ref,
					path: row.path,
					addedAt: row.addedAt as Date | null,
				})),
		];
	}),

	add: personProcedure
		.input(
			z.discriminatedUnion("sourceKind", [
				z.object({
					name: z.string().min(1),
					sourceKind: z.literal("github"),
					repo: z.string().min(1),
					ref: z.string().min(1).optional(),
					path: z.string().min(1).optional(),
				}),
				z.object({
					name: z.string().min(1),
					sourceKind: z.literal("path"),
					repo: z.string().min(1).optional(),
					ref: z.string().min(1).optional(),
					path: z.string().min(1),
				}),
			]),
		)
		.mutation(async ({ ctx, input }) => {
			if (input.name === FIRST_PARTY || isOrganizationMarketplace(input.name)) {
				throw userError({
					code: "BAD_REQUEST",
					message: `"${input.name}" is built in and cannot be replaced`,
					i18nKey: "serverError.plugins.marketplaceReserved",
					params: { name: input.name },
				});
			}

			const [row] = await db
				.insert(pluginMarketplaces)
				.values({
					userId: ctx.session.user.id,
					organizationId: null,
					name: input.name,
					sourceKind: input.sourceKind,
					repo: input.repo ?? null,
					ref: input.ref ?? null,
					path: input.path ?? null,
				})
				.onConflictDoUpdate({
					target: [pluginMarketplaces.userId, pluginMarketplaces.name],
					set: {
						sourceKind: input.sourceKind,
						repo: input.repo ?? null,
						ref: input.ref ?? null,
						path: input.path ?? null,
					},
				})
				.returning();

			return { id: row?.id, name: input.name };
		}),

	remove: personProcedure
		.input(z.object({ name: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			if (input.name === FIRST_PARTY) {
				throw userError({
					code: "BAD_REQUEST",
					message: `"${FIRST_PARTY}" is built in and cannot be removed`,
					i18nKey: "serverError.plugins.marketplaceBuiltinRemove",
					params: { name: FIRST_PARTY },
				});
			}

			const dependents = await db
				.select({ pluginName: pluginInstalls.pluginName })
				.from(pluginInstalls)
				.where(
					and(
						eq(pluginInstalls.userId, ctx.session.user.id),
						eq(pluginInstalls.marketplace, input.name),
						accountOrOrganizationInstalls(ctx.activeOrganizationId),
					),
				);
			if (dependents.length) {
				const names = dependents.map((d) => d.pluginName).join(", ");
				throw userError({
					code: "CONFLICT",
					message: `${dependents.length} installed plugin${dependents.length === 1 ? "" : "s"} came from "${input.name}": ${names}. Remove them first.`,
					i18nKey: "serverError.plugins.marketplaceHasInstalls",
					params: { name: input.name, plugins: names },
				});
			}

			const removed = await db
				.delete(pluginMarketplaces)
				.where(
					and(
						eq(pluginMarketplaces.userId, ctx.session.user.id),
						eq(pluginMarketplaces.name, input.name),
					),
				)
				.returning({ id: pluginMarketplaces.id });

			if (!removed.length) {
				throw userError({
					code: "NOT_FOUND",
					message: `"${input.name}" is not added`,
					i18nKey: "serverError.plugins.marketplaceNotAdded",
					params: { name: input.name },
				});
			}
			return { removed: input.name };
		}),
} satisfies TRPCRouterRecord;

const connectionsRouter = {
	list: personProcedure
		.input(
			z
				.object({
					plugin: z.string().min(1).optional(),
					marketplace: z.string().min(1).optional(),
				})
				.optional(),
		)
		.query(async ({ ctx, input }) => {
			const organizationId = ctx.activeOrganizationId;
			if (!organizationId) return [];
			const wanted = input?.plugin
				? await installedConnectors(
						ctx.session.user.id,
						input.plugin,
						input.marketplace,
					)
				: null;
			const marketplaceOrganizationId =
				(input?.marketplace && wanted?.[0]?.organizationId) || organizationId;
			const leavesWorkspace =
				ctx.sandboxCaller && marketplaceOrganizationId !== organizationId;
			if (wanted?.length === 0 || leavesWorkspace) return [];

			const rows = await db
				.select({
					id: connections.id,
					connector: connections.connector,
					account: connections.externalAccountLabel,
					accountId: connections.externalAccountId,
					user: connections.externalUserLabel,
					scopes: connections.scopes,
					createdAt: connections.createdAt,
				})
				.from(connections)
				.where(
					and(
						eq(connections.organizationId, marketplaceOrganizationId),
						eq(connections.connectedByUserId, ctx.session.user.id),
						isNull(connections.disconnectedAt),
						wanted
							? inArray(
									connections.connector,
									wanted.map((install) => install.connector),
								)
							: undefined,
					),
				);

			return rows.map((row) => ({
				id: row.id,
				plugin: row.connector,
				account: row.user ?? row.account,
				accountId: row.accountId,
				scopes: row.scopes,
				createdAt: row.createdAt,
			}));
		}),

	disconnect: personProcedure
		.input(z.object({ connectionId: z.uuid() }))
		.mutation(async ({ ctx, input }) => {
			const [row] = await db
				.update(connections)
				.set({ disconnectedAt: new Date(), disconnectReason: "user" })
				.where(
					and(
						eq(connections.id, input.connectionId),
						eq(connections.organizationId, requireActiveOrgId(ctx)),
						eq(connections.connectedByUserId, ctx.session.user.id),
						isNull(connections.disconnectedAt),
					),
				)
				.returning({ id: connections.id });

			if (!row) {
				throw userError({
					code: "NOT_FOUND",
					message: "Connection not found",
					i18nKey: "serverError.plugins.connectionNotFound",
				});
			}
			forgetUpstreamTools(row.id);
			return { disconnected: input.connectionId };
		}),
} satisfies TRPCRouterRecord;

const loadSlackPreview = createSlackLinkPreviewLoader({
	resolveTarget,
	slackApi: slack,
});

export const pluginsRouter = createTRPCRouter({
	/** A Slack message or profile link, read with the caller's own Slack. */
	slackLinkPreview: personProcedure
		.input(z.object({ url: z.string().max(2048) }))
		.query(async ({ ctx, input }) =>
			loadSlackPreview({
				href: input.url,
				userId: ctx.session.user.id,
				organizationId: await requireActiveOrgMembership(ctx),
			}),
		),

	list: personProcedure
		.input(
			z
				.object({
					/** Released clients cannot install organization plugins, so they get none unless they ask. */
					includeOrganization: z.boolean().optional(),
				})
				.optional(),
		)
		.query(async ({ ctx, input }) => {
			const organizationId = input?.includeOrganization
				? ctx.activeOrganizationId
				: null;
			const role = organizationId
				? await memberRole(ctx.session.user.id, organizationId)
				: null;
			if (organizationId) {
				await ensureManagedInstalls(ctx.session.user.id, organizationId);
			}
			const [everyInstall, live, published] = await Promise.all([
				db
					.select()
					.from(pluginInstalls)
					.where(eq(pluginInstalls.userId, ctx.session.user.id))
					.orderBy(asc(pluginInstalls.pluginName)),
				ctx.activeOrganizationId
					? db
							.select({
								id: connections.id,
								connector: connections.connector,
								account: connections.externalAccountLabel,
								user: connections.externalUserLabel,
							})
							.from(connections)
							.where(
								and(
									eq(connections.organizationId, ctx.activeOrganizationId),
									eq(connections.connectedByUserId, ctx.session.user.id),
									isNull(connections.disconnectedAt),
								),
							)
					: [],
				organizationId
					? db
							.select()
							.from(organizationPlugins)
							.where(
								and(
									eq(organizationPlugins.organizationId, organizationId),
									accessibleTo(role),
								),
							)
							.orderBy(asc(organizationPlugins.name))
					: [],
			]);

			const publishedById = new Map(published.map((row) => [row.id, row]));
			const installs = everyInstall.flatMap(
				(
					row,
				): ((typeof everyInstall)[number] & {
					latest?: string;
					managed?: boolean;
					iconUrl?: string | null;
				})[] => {
					if (!row.organizationPluginId) return [row];
					const current = publishedById.get(row.organizationPluginId);
					return current
						? [
								{
									...row,
									manifest: current.manifest,
									latest: current.version,
									iconUrl: organizationPluginIconUrl(
										current.organizationId,
										current,
									),
									managed:
										organizationPluginAccess(
											current.installPolicy,
											role ?? "",
										) === "installed",
								},
							]
						: [];
				},
			);

			const held = new Map<
				string,
				{ id: string; account: string | null; user: string | null }[]
			>();
			for (const row of live) {
				const list = held.get(row.connector) ?? [];
				list.push({ id: row.id, account: row.account, user: row.user });
				held.set(row.connector, list);
			}
			/** `connections` leaves out an account that another install lists. */
			const connectorConnected = (slug: string | null | undefined) =>
				Boolean(slug && held.has(slug));

			const installed = installs.map((row) => {
				const slug = installConnector(row);
				const held_ = slug ? (held.get(slug) ?? []) : [];
				const latest =
					row.marketplace === FIRST_PARTY
						? firstPartyManifest(row.pluginName)?.version
						: row.latest;
				return {
					...describe(
						row.manifest as PluginManifest,
						row.marketplace,
						row.iconUrl ?? null,
					),
					connector: slug ?? null,
					installed: true,
					enabled: row.enabled,
					installedAt: row.installedAt as Date | null,
					latestVersion: latest ?? null,
					managed: row.managed ?? false,
					connections: held_,
					connectorConnected: connectorConnected(slug),
					accounts: accountLabels(held_),
				};
			});

			const installedKeys = new Set(
				installs.map((row) => `${row.marketplace}/${row.pluginName}`),
			);

			const claimedByOthers = new Set(
				installs
					.filter((row) => row.marketplace !== FIRST_PARTY)
					.map((row) => installConnector(row))
					.filter((slug): slug is string => slug !== undefined),
			);

			const available = Object.values(FIRST_PARTY_MANIFESTS)
				.filter(
					(manifest) => !installedKeys.has(`${FIRST_PARTY}/${manifest.name}`),
				)
				.map((manifest) => {
					const described = describe(
						manifest as unknown as PluginManifest,
						FIRST_PARTY,
						null,
					);
					const held_ =
						described.connector && !claimedByOthers.has(described.connector)
							? (held.get(described.connector) ?? [])
							: [];
					return {
						...described,
						installed: false,
						enabled: false,
						installedAt: null as Date | null,
						latestVersion: (manifest.version as string) ?? null,
						managed: false,
						connections: held_,
						connectorConnected: connectorConnected(described.connector),
						accounts: accountLabels(held_),
					};
				});

			const claimedByAnyInstall = new Set(
				installs
					.map((row) => installConnector(row))
					.filter((slug): slug is string => slug !== undefined),
			);

			const organizationAvailable = organizationId
				? published
						.filter(
							(row) =>
								!row.removedFromSourceAt &&
								!installedKeys.has(
									`${organizationMarketplace(organizationId)}/${row.name}`,
								),
						)
						.map((row) => {
							const described = describe(
								row.manifest as PluginManifest,
								organizationMarketplace(organizationId),
								organizationPluginIconUrl(organizationId, row),
							);
							const held_ =
								described.connector &&
								!claimedByAnyInstall.has(described.connector)
									? (held.get(described.connector) ?? [])
									: [];
							return {
								...described,
								installed: false,
								enabled: false,
								installedAt: null as Date | null,
								latestVersion: row.version as string | null,
								managed: false,
								connections: held_,
								connectorConnected: connectorConnected(described.connector),
								accounts: accountLabels(held_),
							};
						})
				: [];

			return [...installed, ...available, ...organizationAvailable];
		}),

	install: personProcedure
		.input(
			z.object({
				name: z.string().min(1),
				marketplace: z.string().min(1).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const activation = pluginActivationTracking(ctx, {
				userId: ctx.session.user.id,
				organizationId: ctx.activeOrganizationId,
			});
			const result = await installToAccount(ctx, input).catch(
				activation.failed("plugin_install_failed", {
					plugin: input.name,
					marketplace: input.marketplace,
				}),
			);
			activation.installed(result);
			return result;
		}),

	setEnabled: personProcedure
		.input(
			z.object({
				name: z.string().min(1),
				marketplace: z.string().min(1).optional(),
				enabled: z.boolean(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const install = await installRecord(
				ctx.session.user.id,
				ctx.activeOrganizationId,
				input.name,
				input.marketplace,
			).catch(ambiguous);
			if (!install) throw notInstalled(input.name);

			const [changed] = await db
				.update(pluginInstalls)
				.set({ enabled: input.enabled })
				.where(
					and(
						eq(pluginInstalls.id, install.id),
						ne(pluginInstalls.enabled, input.enabled),
					),
				)
				.returning({ id: pluginInstalls.id });

			if (changed) {
				pluginActivationTracking(ctx, {
					userId: ctx.session.user.id,
					organizationId: ctx.activeOrganizationId,
				}).enabledSet({
					plugin: input.name,
					marketplace: install.marketplace,
					enabled: input.enabled,
				});
			} else {
				const [unchanged] = await db
					.select({ id: pluginInstalls.id })
					.from(pluginInstalls)
					.where(eq(pluginInstalls.id, install.id))
					.limit(1);
				if (!unchanged) throw notInstalled(input.name);
			}

			return {
				plugin: input.name,
				marketplace: install.marketplace,
				enabled: input.enabled,
			};
		}),

	uninstall: personProcedure
		.input(
			z.object({
				name: z.string().min(1),
				marketplace: z.string().min(1).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const activation = pluginActivationTracking(ctx, {
				userId: ctx.session.user.id,
				organizationId: ctx.activeOrganizationId,
			});
			const result = await uninstallFromAccount(ctx, input).catch(
				activation.failed("plugin_uninstall_failed", {
					plugin: input.name,
					marketplace: input.marketplace,
				}),
			);
			activation.uninstalled({
				plugin: result.uninstalled,
				marketplace: result.marketplace,
				disconnected: result.disconnected,
			});
			return result;
		}),

	marketplaces: marketplacesRouter,
	connections: connectionsRouter,
	organization: organizationPluginsRouter,
});
