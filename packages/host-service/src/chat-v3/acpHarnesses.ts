import { presetForAcpHarness } from "@superset/chat/core";
import type { HarnessFactory, ResolveAttachment } from "@superset/chat-runtime";
import { createAcpAdapter } from "@superset/chat-runtime";
import {
	DEFAULT_EFFORT_ID,
	getAgentModelSupport,
	isCustomPreset,
} from "@superset/shared/agent-models";
import { withOriginalPath } from "../codex-images";
import type { HostDb } from "../db";
import { captureSessionAccount } from "../trpc/router/usage/session-account/session-account";
import { ACP_HARNESSES } from "./acpCatalogue";
import { type AcpLaunch, resolveAcpLaunch } from "./acpLaunch";
import { chatAgentConfig } from "./agentEnv";
import { storeAgentImage } from "./agentImages";
import type { ChatAgentBridge } from "./chatAgentBridge";

export type AttachmentResolvers = {
	original: ResolveAttachment;
	codex: ResolveAttachment;
};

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

	return (options) => {
		const config = chatAgentConfig(db, options.agentConfigId, preset);
		const choosesOwnModel = config !== null && isCustomPreset(config.presetId);
		return createAcpAdapter({
			command: entry.binary,
			...(discovery ? { startupTimeoutMs: discovery.startupTimeoutMs } : {}),
			cwd: options.cwd,
			resolveAttachment,
			storeImage: storeAgentImage,
			...(entry.binary === "codex"
				? { mapItem: withOriginalPath(options.cwd) }
				: {}),
			...(entry.startModeId ? { defaultModeId: entry.startModeId } : {}),
			...(defaultModelId && !choosesOwnModel ? { defaultModelId } : {}),
			...(discovery ? {} : { defaultEffortId: DEFAULT_EFFORT_ID }),
			...(entry.failureReply ? { failureReply: entry.failureReply } : {}),
			...(entry.replanFromModeId
				? { replanFromModeId: entry.replanFromModeId }
				: {}),
			startModelMeta: entry.startModelMeta,
			...(entry.clientApprovalModes ? { clientApprovalModes: true } : {}),
			...(entry.fullAccessOverModeIds
				? { fullAccessOverModeIds: entry.fullAccessOverModeIds }
				: {}),
			...(entry.forkAtMessage ? { forkAtMessage: true } : {}),
			...(entry.protocolVersion
				? { protocolVersion: entry.protocolVersion }
				: {}),
			onSpawn: (pid) => agents?.spawned(options.sessionId, pid),
			launch: async () => {
				const launch =
					discovery?.launch ?? (await resolveAcpLaunch(db, options));
				const env = launch.env;
				if (!discovery) {
					if (entry.binary === "claude" || entry.binary === "codex")
						await agents?.launching(
							options.sessionId,
							entry.binary,
							env,
							launch.identity.command,
							options.relaunchAccountKey,
						);
					void captureSessionAccount(
						entry.binary,
						(entry.binary === "codex"
							? env.CODEX_HOME
							: env.CLAUDE_CONFIG_DIR) ?? "",
						Boolean(
							entry.binary === "codex"
								? env.OPENAI_API_KEY
								: env.ANTHROPIC_API_KEY,
						),
					)
						.then((account) => {
							if (account) agents?.accountCaptured(options.sessionId, account);
						})
						.catch(() => undefined);
				}
				return launch;
			},
		});
	};
}

export function acpHarnessEntries(
	db: HostDb,
	resolvers: AttachmentResolvers,
	agents?: ChatAgentBridge,
): [string, HarnessFactory][] {
	const entries: [string, HarnessFactory][] = [];
	for (const [harness, { binary }] of Object.entries(ACP_HARNESSES)) {
		const factory = acpHarnessFactory(
			harness,
			db,
			binary === "codex" ? resolvers.codex : resolvers.original,
			agents,
		);
		if (factory) entries.push([harness, factory]);
	}
	return entries;
}
