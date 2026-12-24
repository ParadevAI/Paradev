import { presetForAcpHarness } from "@superset/chat/core";
import type { HarnessFactory, ResolveAttachment } from "@superset/chat-runtime";
import { createAcpAdapter } from "@superset/chat-runtime";
import {
	DEFAULT_EFFORT_ID,
	getAgentModelSupport,
} from "@superset/shared/agent-models";
import type { HostDb } from "../db";
import {
	isAgentRouted,
	localDefaultAgents,
} from "../trpc/router/agent-router/route-state";
import { captureSessionAccount } from "../trpc/router/usage/session-account/session-account";
import { ACP_HARNESSES } from "./acpCatalogue";
import { type AcpLaunch, resolveAcpLaunch } from "./acpLaunch";
import { storeAgentImage } from "./agentImages";
import type { ChatAgentBridge } from "./chatAgentBridge";

export function acpHarnessFactory(
	harness: string,
	db: HostDb,
	resolveAttachment: ResolveAttachment,
	agents?: ChatAgentBridge,
	discovery?: { launch: AcpLaunch; startupTimeoutMs: number },
): HarnessFactory | null {
	const entry = ACP_HARNESSES[harness];
	if (!entry) return null;
	const preset = presetForAcpHarness(harness);
	// Discovery reads what the agent runs on its own, so it takes no default of ours.
	const defaultModelId =
		preset && !discovery
			? getAgentModelSupport(preset)?.defaultModel
			: undefined;

	return (options) =>
		createAcpAdapter({
			command: entry.binary,
			...(discovery ? { startupTimeoutMs: discovery.startupTimeoutMs } : {}),
			cwd: options.cwd,
			resolveAttachment,
			storeImage: storeAgentImage,
			...(entry.startModeId ? { defaultModeId: entry.startModeId } : {}),
			...(defaultModelId ? { defaultModelId } : {}),
			...(discovery ? {} : { defaultEffortId: DEFAULT_EFFORT_ID }),
			...(entry.failureReply ? { failureReply: entry.failureReply } : {}),
			...(entry.replanFromModeId
				? { replanFromModeId: entry.replanFromModeId }
				: {}),
			...(entry.clientApprovalModes ? { clientApprovalModes: true } : {}),
			...(entry.forkAtMessage ? { forkAtMessage: true } : {}),
			...(entry.protocolVersion
				? { protocolVersion: entry.protocolVersion }
				: {}),
			onSpawn: (pid) => agents?.spawned(options.sessionId, pid),
			launch: async () => {
				const launch =
					discovery?.launch ?? (await resolveAcpLaunch(db, options));
				const env = launch.env;
				const agent = entry.binary;
				if (!discovery && (agent === "codex" || agent === "claude")) {
					const routed =
						env.SUPERSET_ORGANIZATION_ID &&
						!localDefaultAgents().includes(agent)
							? isAgentRouted(agent, env.SUPERSET_ORGANIZATION_ID)
							: false;
					void Promise.all([
						routed,
						captureSessionAccount(
							entry.binary,
							(entry.binary === "codex"
								? env.CODEX_HOME
								: env.CLAUDE_CONFIG_DIR) ?? "",
							Boolean(
								entry.binary === "codex"
									? env.OPENAI_API_KEY
									: env.ANTHROPIC_API_KEY,
							),
						),
					])
						.then(([managedAtLaunch, account]) => {
							if (account)
								agents?.accountCaptured(options.sessionId, {
									...account,
									managedAtLaunch,
								});
						})
						.catch(() => undefined);
				}
				return launch;
			},
		});
}

export function acpHarnessEntries(
	db: HostDb,
	resolveAttachment: ResolveAttachment,
	agents?: ChatAgentBridge,
): [string, HarnessFactory][] {
	const entries: [string, HarnessFactory][] = [];
	for (const harness of Object.keys(ACP_HARNESSES)) {
		const factory = acpHarnessFactory(harness, db, resolveAttachment, agents);
		if (factory) entries.push([harness, factory]);
	}
	return entries;
}
