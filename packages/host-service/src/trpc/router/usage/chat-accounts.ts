import { presetForAnyHarness } from "@superset/chat/core";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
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
import { getDefaultAccountSelections } from "./default-account";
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
		!live ||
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
	return { chat, live, agent: agent as Provider };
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
	runningSelection: string | null = selection,
) {
	const routed = managed
		.filter(
			(a) =>
				a.agent === agent && a.status !== "expired" && a.status !== "revoked",
		)
		.sort((a, b) => a.priority - b.priority);
	const primary = preferLocal
		? undefined
		: (routed.find((a) => a.isDefault) ?? routed[0]);
	const rows = routed.map((a) => ({
		key: routerOrderKey(a.id),
		name: a.label || a.email || a.hint,
		email: a.email,
		current: a === primary,
		available: a.status === "ok" && hasAvailableQuota(a.quota),
		managed: true,
		api: a.kind === "api_key",
		percent: usage(a.quota),
	}));
	for (const a of local) {
		if (
			a.agent !== agent ||
			a.status === "signed_out" ||
			a.status === "token_expired"
		)
			continue;
		rows.push({
			key: localOrderKey(a.selection),
			name:
				a.label ||
				(a.email &&
				local.filter((b) => b.agent === agent && b.email === a.email).length ===
					1
					? a.email
					: a.sourceLabel),
			email: a.email,
			current: !primary && runningSelection === a.selection,
			available: isLocalAccountUsable(a),
			managed: false,
			api: a.credentialKind === "api_key",
			percent: usage(a.windows),
		});
	}
	const current = rows.find((a) => a.current);
	const defaultKey = primary
		? routerOrderKey(primary.id)
		: localOrderKey(selection);
	const defaultName = rows.find((a) => a.key === defaultKey)?.name ?? null;
	const choices = rows.filter(
		(a) =>
			!a.current &&
			a.available &&
			(a.managed === current?.managed ||
				!current?.email ||
				a.email !== current.email ||
				a.api !== current.api),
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

export async function chatAccounts(
	ctx: HostServiceContext,
	input: LimitedChat,
	getLocal: () => Promise<UsageAccount[]>,
) {
	const session = limitedChat(ctx, input);
	if (!session) return null;
	const { agent } = session;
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
	const snapshot = ctx.terminalAgentStore
		.list()
		.find((binding) => binding.chatSessionId === input.sessionId)?.account;
	const defaults = getDefaultAccountSelections(ctx.db);
	const selection =
		agent === "claude" ? defaults.claudeConfigDir : defaults.codexHome;
	return chatAccountChoices(
		agent,
		managed,
		local,
		localDefaultAgents().includes(agent),
		selection,
		snapshot?.agent === agent ? snapshot.selection : selection,
	);
}

export async function changeLimitedAccount({
	scheduled,
	respond,
	select,
	stillLimited,
	relaunch,
}: {
	scheduled: boolean;
	respond: (action: "cancel_resume_at_reset" | "resume_at_reset") => void;
	select: () => Promise<unknown>;
	stillLimited: () => boolean;
	relaunch: () => Promise<boolean>;
}) {
	if (scheduled) respond("cancel_resume_at_reset");
	let restarted = false;
	try {
		await select();
		if (stillLimited()) restarted = await relaunch();
		return restarted;
	} finally {
		if (scheduled && !restarted && stillLimited()) respond("resume_at_reset");
	}
}

export function switchChatAccount(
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
		return changeLimitedAccount({
			scheduled: live.state.usageLimit?.resumeAtReset === true,
			respond: (action) => live.respondToUsageLimit(action),
			select: () =>
				choice.managed
					? makeRouterAccountDefault(
							caller(ctx),
							choice.key.slice("router:".length),
						)
					: setLocal(agent, choice.key.slice("local:".length) || null),
			stillLimited: () => limitedChat(ctx, input)?.live === live,
			relaunch: () => chat.commands.relaunchSession(input.sessionId),
		});
	});
}
