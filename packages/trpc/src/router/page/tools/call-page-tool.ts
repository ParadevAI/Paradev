import type { PageShareRole, SelectPage } from "@superset/db/schema";
import type {
	PageToolAccount,
	PageToolServerReply,
} from "@superset/shared/page-tools";
import {
	AmbiguousPluginError,
	PluginNotInstalledError,
	type PluginTarget,
	PluginTargetError,
} from "../../plugins/proxy";
import {
	type AccountRef,
	accountLabel,
} from "../../plugins/proxy/account-argument";
import { isPageReadable } from "../access";

export interface CallPageToolInput {
	pageId: string;
	userId: string;
	organizationId: string;
	plugin: string;
	tool: string;
	args: Record<string, unknown>;
}

export interface CallPageToolDeps {
	findGrant(
		pageId: string,
		userId: string,
		plugin: string,
	): Promise<{
		connectionId: string | null;
		marketplace: string | null;
	} | null>;
	resolveTarget(request: {
		userId: string;
		organizationId: string | null;
		plugin: string;
		marketplace?: string;
		connectionId?: string | null;
	}): Promise<PluginTarget>;
	callTool(
		target: PluginTarget,
		tool: string,
		args: Record<string, unknown>,
	): Promise<unknown>;
	pluginInfo(
		userId: string,
		plugin: string,
		marketplace?: string,
	): Promise<{
		label: string;
		accountless: boolean;
		marketplace: string;
	} | null>;
	/** The one same-named install that can use the approved connection, or null. */
	approvedMarketplace(
		userId: string,
		organizationId: string,
		plugin: string,
		connectionId: string,
	): Promise<string | null>;
	pinGrant(
		pageId: string,
		userId: string,
		plugin: string,
		connectionId: string,
		marketplace: string,
	): Promise<boolean>;
}

export function pageToolAccess(
	page: SelectPage | undefined,
	userId: string,
	shareRole: PageShareRole | null = null,
): "ok" | "not_found" {
	if (!page || page.takenDownAt || !isPageReadable(page, userId, shareRole)) {
		return "not_found";
	}
	return "ok";
}

function singleAccount(target: PluginTarget): AccountRef | null {
	if (target.kind !== "first-party" && target.kind !== "remote") return null;
	return target.account ?? null;
}

export function pinForGrant(target: PluginTarget): string | null {
	return singleAccount(target)?.connectionId ?? null;
}

export type GrantToolResult =
	| { ok: true }
	| {
			ok: false;
			status: Extract<PageToolServerReply["status"], "needs_grant">;
	  };

// The page runner calls the tool again after a grant, so an unsaved grant
// replies `needs_grant` there and the viewer is asked again.
export async function saveGrant(
	stillHolds: () => Promise<boolean>,
	save: () => Promise<void>,
): Promise<GrantToolResult> {
	if (!(await stillHolds())) return { ok: false, status: "needs_grant" };
	await save();
	return { ok: true };
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

const TOOL_ERROR_MAX_LENGTH = 1000;

function isToolError(result: unknown): result is { content?: unknown } {
	return (
		typeof result === "object" &&
		result !== null &&
		(result as { isError?: unknown }).isError === true
	);
}

function toolErrorMessage({ content }: { content?: unknown }): string {
	const text = Array.isArray(content)
		? content
				.flatMap((part) =>
					part?.type === "text" && typeof part.text === "string"
						? [part.text]
						: [],
				)
				.join("\n")
				.trim()
		: "";
	return text.slice(0, TOOL_ERROR_MAX_LENGTH) || "The tool reported an error";
}

type Resolved = { target: PluginTarget } | { reply: PageToolServerReply };

interface DescribedPlugin {
	pluginLabel: string;
	marketplace: string;
}

async function resolveGranted(
	deps: CallPageToolDeps,
	input: CallPageToolInput,
	described: DescribedPlugin,
	marketplace: string | undefined,
	connectionId: string | null,
): Promise<Resolved> {
	const { pluginLabel } = described;
	const resolve = (id: string | null) =>
		deps.resolveTarget({
			userId: input.userId,
			organizationId: input.organizationId,
			plugin: input.plugin,
			marketplace,
			connectionId: id,
		});

	let target: PluginTarget;
	try {
		target = await resolve(connectionId);
		if (target.kind === "needs-auth" && connectionId) {
			const remaining = await resolve(null);
			const account = singleAccount(remaining);
			if (account) {
				return {
					reply: {
						status: "needs_account",
						...described,
						accounts: [
							{
								connectionId: account.connectionId,
								label: accountLabel(account),
							},
						],
					},
				};
			}
			target = remaining;
		}
	} catch (error) {
		if (error instanceof PluginNotInstalledError) {
			return { reply: { status: "needs_install", pluginLabel } };
		}
		if (error instanceof AmbiguousPluginError) {
			return {
				reply: { status: "error", code: "invalid", message: errorText(error) },
			};
		}
		if (error instanceof PluginTargetError) {
			return {
				reply: {
					status: "error",
					code: "unavailable",
					message: errorText(error),
				},
			};
		}
		throw error;
	}

	if (target.kind === "needs-auth") {
		return {
			reply: {
				status: "needs_connection",
				pluginLabel,
				connectUrl: target.connectUrl,
			},
		};
	}
	if (target.kind === "multi") {
		const accounts: PageToolAccount[] = target.accounts.map((account) => ({
			connectionId: account.connectionId,
			label: accountLabel(account),
		}));
		return { reply: { status: "needs_account", ...described, accounts } };
	}
	return { target };
}

export async function callPageTool(
	deps: CallPageToolDeps,
	input: CallPageToolInput,
): Promise<PageToolServerReply> {
	const findGrant = () =>
		deps.findGrant(input.pageId, input.userId, input.plugin);
	let grant: Awaited<ReturnType<typeof findGrant>> | undefined;
	let marketplace: string | undefined;
	let plugin: Awaited<ReturnType<CallPageToolDeps["pluginInfo"]>>;
	try {
		plugin = await deps.pluginInfo(input.userId, input.plugin);
	} catch (error) {
		if (!(error instanceof AmbiguousPluginError)) throw error;
		grant = await findGrant();
		const approved =
			grant?.marketplace ??
			(grant?.connectionId
				? await deps.approvedMarketplace(
						input.userId,
						input.organizationId,
						input.plugin,
						grant.connectionId,
					)
				: null);
		if (!approved) {
			return { status: "error", code: "invalid", message: error.message };
		}
		marketplace = approved;
		plugin = await deps.pluginInfo(input.userId, input.plugin, marketplace);
	}
	if (plugin === null) {
		return { status: "error", code: "invalid", message: "Unknown plugin" };
	}
	const described = {
		pluginLabel: plugin.label,
		marketplace: plugin.marketplace,
	};
	const needsGrant: PageToolServerReply = plugin.accountless
		? { status: "needs_grant", ...described, accountless: true }
		: { status: "needs_grant", ...described };
	type Grant = Awaited<ReturnType<typeof findGrant>>;
	const covers = (found: Grant): found is NonNullable<Grant> =>
		found !== null &&
		(found.marketplace === null || found.marketplace === described.marketplace);
	const resolveFor = (found: NonNullable<Grant>) =>
		resolveGranted(
			deps,
			input,
			described,
			found.marketplace ?? marketplace,
			found.connectionId,
		);
	grant ??= await findGrant();
	if (!covers(grant)) return needsGrant;

	let resolved = await resolveFor(grant);
	if ("reply" in resolved) return resolved.reply;

	const pin = grant.connectionId ? null : pinForGrant(resolved.target);
	if (
		pin &&
		!(await deps.pinGrant(
			input.pageId,
			input.userId,
			input.plugin,
			pin,
			resolved.target.marketplace,
		))
	) {
		const saved = await findGrant();
		if (!covers(saved)) return needsGrant;
		if (saved.connectionId !== pin) {
			resolved = await resolveFor(saved);
			if ("reply" in resolved) return resolved.reply;
		}
	}

	try {
		const result = await deps.callTool(resolved.target, input.tool, input.args);
		if (isToolError(result)) {
			return {
				status: "error",
				code: "tool_error",
				message: toolErrorMessage(result),
			};
		}
		return { status: "ok", result };
	} catch (error) {
		return {
			status: "error",
			code: error instanceof PluginTargetError ? "unavailable" : "tool_error",
			message: errorText(error),
		};
	}
}
