import { hasProviderOverride } from "@superset/agent-setup";
import { presetForAnyHarness } from "@superset/chat/core";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { agentCliCommand, chatAgentCommand } from "../../../chat-v3/agentCli";
import { buildChatAgentEnv } from "../../../chat-v3/agentEnv";
import {
	type ChatTarget,
	canRouteChat,
	chatLaunchTarget,
	withChatAccount,
} from "../../../chat-v3/chatLaunchTarget";
import {
	chatLaunchPresetId,
	resolveHostAgentConfig,
} from "../../../terminal-agents/agent-config";
import type { HostServiceContext } from "../../../types";
import {
	caller,
	listAndSyncRouterAccounts,
	makeRouterAccountDefault,
} from "../agent-router/agent-router";
import { isAgentRouted, localDefaultAgents } from "../agent-router/route-state";
import type { RouterAccount } from "../agent-router/types";
import {
	hasAvailableQuota,
	inAccountOrderQueue,
	isLocalAccountUsable,
	localOrderKey,
	routerOrderKey,
} from "./account-order";
import {
	ambientClaudeConfigDir,
	getDefaultAccountSelections,
} from "./default-account";
import type { UsageAccount } from "./types";

export const limitedChatInput = z.object({
	sessionId: z.string().min(1),
	hitAtMs: z.number(),
});
type LimitedChat = z.infer<typeof limitedChatInput>;
type Provider = "claude" | "codex";

export function pinsChatAccount(agent: Provider, env: Record<string, string>) {
	return agent === "claude"
		? [
				"CLAUDE_CONFIG_DIR",
				"ANTHROPIC_API_KEY",
				"ANTHROPIC_AUTH_TOKEN",
				"CLAUDE_CODE_OAUTH_TOKEN",
				"ANTHROPIC_BASE_URL",
			].some((key) => key in env)
		: ["CODEX_HOME", "OPENAI_API_KEY", "OPENAI_BASE_URL", "CODEX_API_KEY"].some(
				(key) => key in env,
			);
}

function limitedChat(
	ctx: HostServiceContext,
	{ sessionId, hitAtMs }: LimitedChat,
) {
	const chat = ctx.runtime.chat?.();
	const live = chat?.live.get(sessionId);
	const agent = live && presetForAnyHarness(live.state.harness);
	if (
		!chat ||
		!live?.cwd ||
		live.state.usageLimit?.hitAtMs !== hitAtMs ||
		(agent !== "claude" && agent !== "codex") ||
		!chat.commands.canRelaunchSession(sessionId)
	)
		return null;
	const config = live.agentConfigId
		? resolveHostAgentConfig(ctx.db, live.agentConfigId)
		: null;
	if (
		config &&
		chatLaunchPresetId(config) === agent &&
		pinsChatAccount(agent, config.env)
	)
		return null;
	return { chat, live, cwd: live.cwd, agent: agent as Provider };
}

function usage(windows: readonly { usedPercent: number }[]) {
	const values = windows
		.map((w) => w.usedPercent)
		.filter((n) => Number.isFinite(n) && n >= 0);
	return values.length ? Math.min(100, Math.max(...values)) : null;
}

export function chatAccountChoices(
	agent: Provider,
	managed: RouterAccount[],
	local: UsageAccount[],
	preferLocal: boolean,
	selection: string | null,
	running?: ChatTarget,
) {
	const routed = managed
		.filter(
			(a) =>
				a.agent === agent && a.status !== "expired" && a.status !== "revoked",
		)
		.sort((a, b) => a.priority - b.priority);
	const routerDefault = routed.find((a) => a.isDefault) ?? routed[0];
	const primary = preferLocal ? undefined : routerDefault;
	const defaultKey = primary
		? routerOrderKey(primary.id)
		: localOrderKey(selection);
	const currentKey =
		running?.kind === "local"
			? localOrderKey(running.selection)
			: running?.kind === "router"
				? running.accountId
					? routerOrderKey(running.accountId)
					: routerDefault && routerOrderKey(routerDefault.id)
				: defaultKey;
	const localLogins = local.filter(
		(a) =>
			a.agent === agent &&
			a.status !== "signed_out" &&
			a.status !== "token_expired",
	);
	const rows = routed.map((a) => ({
		key: routerOrderKey(a.id),
		name: a.label || a.email || a.hint,
		email: a.email?.toLowerCase(),
		plan: a.plan?.toLowerCase(),
		quotaIdentity: null as string | null,
		current: routerOrderKey(a.id) === currentKey,
		available: a.status === "ok" && hasAvailableQuota(a.quota),
		managed: true,
		api: a.kind === "api_key",
		percent: usage(a.quota),
	}));
	for (const a of localLogins) {
		rows.push({
			key: localOrderKey(a.selection),
			name:
				a.label ||
				(a.email && localLogins.filter((b) => b.email === a.email).length === 1
					? a.email
					: a.sourceLabel),
			email: a.localSetupToken ? undefined : a.email?.toLowerCase(),
			plan: a.plan?.toLowerCase(),
			quotaIdentity:
				a.credentialKind === "subscription" && !a.localSetupToken
					? (a.quotaIdentity ?? a.accountKey)
					: null,
			current: localOrderKey(a.selection) === currentKey,
			available: isLocalAccountUsable(a),
			managed: false,
			api: a.credentialKind === "api_key",
			percent: usage(a.windows),
		});
	}
	const current = rows.find((a) => a.current);
	const defaultName = rows.find((a) => a.key === defaultKey)?.name ?? null;
	const matches =
		current?.email && !current.api
			? rows.filter(
					(a) =>
						a.managed !== current.managed &&
						!a.api &&
						a.email === current.email &&
						(!a.plan || !current.plan || a.plan === current.plan),
				)
			: [];
	const duplicate = matches.length === 1 ? matches[0] : undefined;
	const choices = rows.filter(
		(a) =>
			!a.current &&
			a.available &&
			a !== duplicate &&
			(!current?.quotaIdentity || a.quotaIdentity !== current.quotaIdentity),
	);
	return {
		current: current?.name ?? null,
		defaultName,
		defaultKey,
		currentIsDefault: current?.key === defaultKey,
		choices: choices.map(({ key, name, managed, api, percent }) => ({
			key,
			name,
			managed,
			api,
			percent,
		})),
	};
}

type LimitedSession = NonNullable<ReturnType<typeof limitedChat>>;

async function chatLaunch(
	ctx: HostServiceContext,
	{ agent, live, cwd }: LimitedSession,
) {
	const env = await buildChatAgentEnv({
		db: ctx.db,
		cwd,
		workspaceId: live.scopeId,
		terminalId: live.terminalId,
		agentConfigId: live.agentConfigId,
		presetId: agent,
	});
	if (await hasProviderOverride(agent, env, cwd)) return null;
	const canRoute = canRouteChat(
		agent,
		env,
		ctx.organizationId,
		chatAgentCommand(live.state.harness, agentCliCommand(agent, env)),
	);
	return { env, canRoute };
}

async function matchesLaunch(
	ctx: HostServiceContext,
	session: LimitedSession,
	key: string,
) {
	const launch = await chatLaunch(ctx, session);
	if (!launch) return false;
	const { agent } = session;
	const routed =
		(await isAgentRouted(agent, ctx.organizationId)) &&
		!localDefaultAgents().includes(agent);
	if (routed) return launch.canRoute && key.startsWith("router:");
	const { claudeConfigDir, codexHome } = getDefaultAccountSelections(ctx.db);
	const selected = agent === "claude" ? claudeConfigDir : codexHome;
	const profile =
		agent === "claude" ? launch.env.CLAUDE_CONFIG_DIR : launch.env.CODEX_HOME;
	return key === localOrderKey(selected) && (!selected || selected === profile);
}

export async function chatAccounts(
	ctx: HostServiceContext,
	input: LimitedChat,
	getLocal: () => Promise<UsageAccount[]>,
) {
	const session = limitedChat(ctx, input);
	if (!session) return null;
	const { agent, cwd } = session;
	const [managed, local] = await Promise.all([
		listAndSyncRouterAccounts(caller(ctx)).catch(async (error) => {
			if (
				process.env.SUPERSET_HOST_RUN_MODE === "sandbox" ||
				(await isAgentRouted(agent, ctx.organizationId))
			)
				throw error;
			return [];
		}),
		process.env.SUPERSET_HOST_RUN_MODE === "sandbox" ? [] : getLocal(),
	]);
	const launch = await chatLaunch(ctx, session);
	if (!launch) return null;
	const running = await chatLaunchTarget(session.live);
	const defaults = getDefaultAccountSelections(ctx.db);
	const selection =
		agent === "claude" ? defaults.claudeConfigDir : defaults.codexHome;
	const { env, canRoute } = launch;
	const eligible = await Promise.all(
		local
			.filter((a) => a.agent === agent)
			.map(async (account) => {
				const profile =
					agent === "codex"
						? {
								CODEX_HOME:
									account.selection ?? env.SUPERSET_AMBIENT_CODEX_HOME,
							}
						: {
								CLAUDE_CONFIG_DIR:
									account.selection ?? ambientClaudeConfigDir(env),
							};
				return (await hasProviderOverride(agent, { ...env, ...profile }, cwd))
					? null
					: account;
			}),
	);
	return chatAccountChoices(
		agent,
		canRoute ? managed : [],
		eligible.filter((a) => a !== null),
		localDefaultAgents().includes(agent),
		selection,
		running,
	);
}

export async function changeLimitedAccount({
	getLimit,
	respond,
	select,
	stillLimited,
	relaunch,
}: {
	getLimit: () => { revision: number; resumeAtReset?: boolean } | undefined;
	respond: (action: "cancel_resume_at_reset" | "resume_at_reset") => void;
	select: () => Promise<unknown>;
	stillLimited: () => boolean;
	relaunch: () => Promise<boolean>;
}) {
	const scheduled = getLimit()?.resumeAtReset;
	if (scheduled) respond("cancel_resume_at_reset");
	const paused = getLimit();
	let restarted = false;
	try {
		await select();
		if (stillLimited()) restarted = await relaunch();
		return restarted;
	} finally {
		if (
			scheduled &&
			!restarted &&
			paused &&
			getLimit()?.revision === paused.revision
		)
			respond("resume_at_reset");
	}
}

export async function switchChatAccount(
	ctx: HostServiceContext,
	input: LimitedChat & { key: string },
	getLocal: () => Promise<UsageAccount[]>,
	setLocal: (agent: Provider, selection: string | null) => Promise<void>,
) {
	return inAccountOrderQueue(async () => {
		const accounts = await chatAccounts(ctx, input, getLocal);
		const choice = accounts?.choices.find((a) => a.key === input.key);
		const session = limitedChat(ctx, input);
		if (!choice || !session) throw new TRPCError({ code: "CONFLICT" });
		const { chat, live, agent } = session;

		const restarted = await changeLimitedAccount({
			getLimit: () =>
				chat.live.get(input.sessionId) === live && live.state.usageLimit
					? {
							revision: live.usageLimitRevision,
							resumeAtReset: live.state.usageLimit.resumeAtReset,
						}
					: undefined,
			respond: (action) => live.respondToUsageLimit(action),
			select: async () => {
				if (choice.managed) {
					await makeRouterAccountDefault(
						caller(ctx),
						choice.key.slice("router:".length),
						agent,
					);
				} else {
					await setLocal(agent, choice.key.slice("local:".length) || null);
				}
				if (!(await matchesLaunch(ctx, session, choice.key)))
					throw new TRPCError({ code: "CONFLICT" });
			},
			stillLimited: () => limitedChat(ctx, input)?.live === live,
			relaunch: () =>
				withChatAccount(ctx.db, input.sessionId, choice.key, async () => {
					if (!(await chat.commands.relaunchSession(input.sessionId)))
						return false;
					return (await chat.live.get(input.sessionId)?.whenStarted()) === true;
				}),
		});
		return restarted;
	});
}
