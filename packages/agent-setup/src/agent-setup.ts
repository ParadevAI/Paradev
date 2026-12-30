import {
	AGENT_SETUP_TARGETS,
	type AgentSetupTargetId,
} from "./agent-setup-targets";
import {
	cleanupGlobalOpenCodePlugin,
	createAgyHooksJson,
	createAgyWrapper,
	createAmpPlugin,
	createAmpWrapper,
	createClaudeSettingsJson,
	createClaudeWrapper,
	createCodexHooksJson,
	createCodexWrapper,
	createCopilotHookScript,
	createCopilotWrapper,
	createCursorAgentWrapper,
	createCursorHookScript,
	createCursorHooksJson,
	createDevinConfigJson,
	createDevinWrapper,
	createDroidSettingsJson,
	createDroidWrapper,
	createGeminiHookScript,
	createGeminiSettingsJson,
	createGeminiWrapper,
	createGrokConfigToml,
	createGrokHooksJson,
	createGrokWrapper,
	createKimiConfigToml,
	createKimiWrapper,
	createMastraHooksJson,
	createMastraWrapper,
	createMuseManagedHooksFile,
	createMuseSettingsJson,
	createMuseWrapper,
	createOmpExtension,
	createOpenCodePlugin,
	createOpenCodeTuiPlugin,
	createOpenCodeWrapper,
	createPiExtension,
	createUfoWrapper,
	createVibeHooksToml,
	createVibeWrapper,
	removeAgyManagedHooks,
	removeAmpPlugin,
	removeClaudeManagedHooks,
	removeCodexManagedHooks,
	removeCursorManagedHooks,
	removeDevinManagedHooks,
	removeDroidManagedHooks,
	removeGeminiManagedHooks,
	removeGrokManagedHooks,
	removeKimiManagedHooks,
	removeMastraManagedHooks,
	removeMuseManagedHooks,
	removeOmpExtension,
	removeOpenCodeTuiPlugin,
	removePiExtension,
	removeVibeManagedHooks,
} from "./agent-wrappers";
import { createArtifactGuardScript } from "./artifact-guard-hook";
import { resolveDisabledSkillIds } from "./disabled-skills";
import { createManagedSkills } from "./managed-skills";
import { createNotifyScript } from "./notify-hook";

type LabeledAction = readonly [label: string, action: () => void];

/** Shared prerequisites: per-agent hooks reference these scripts. */
const BOOTSTRAP_SETUP: readonly LabeledAction[] = [
	["cleanup-global-opencode-plugin", cleanupGlobalOpenCodePlugin],
	["notify-script", createNotifyScript],
	["artifact-guard-script", createArtifactGuardScript],
];

interface AgentSetupDefinition {
	/**
	 * Writers that provision or refresh the wrapper under ~/.paradev/bin.
	 * They run even when the user disables the agent's hook integration, so a
	 * stale wrapper cannot stay on PATH. Empty for agents without a wrapper.
	 */
	wrappers: readonly (() => void)[];
	/** Writers that (re)register the agent's Superset hooks/global config. */
	setup: readonly (() => void)[];
	/**
	 * Removes Superset's footprint from the agent's global config when the
	 * user disables its hook integration. Wrappers and scripts under
	 * ~/.paradev/ stay — they are Superset-owned and inert outside its
	 * terminals. Absent when the agent has no global footprint (Copilot,
	 * OpenCode).
	 */
	teardown?: readonly (() => void)[];
}

const AGENT_SETUP_DEFINITIONS: Record<
	AgentSetupTargetId,
	AgentSetupDefinition
> = {
	amp: {
		wrappers: [createAmpWrapper],
		setup: [createAmpPlugin],
		teardown: [removeAmpPlugin],
	},
	claude: {
		wrappers: [createClaudeWrapper],
		setup: [createClaudeSettingsJson],
		teardown: [removeClaudeManagedHooks],
	},
	codex: {
		wrappers: [createCodexWrapper],
		setup: [createCodexHooksJson],
		teardown: [removeCodexManagedHooks],
	},
	droid: {
		wrappers: [createDroidWrapper],
		setup: [createDroidSettingsJson],
		teardown: [removeDroidManagedHooks],
	},
	opencode: {
		wrappers: [createOpenCodeWrapper],
		setup: [createOpenCodePlugin, createOpenCodeTuiPlugin],
		teardown: [removeOpenCodeTuiPlugin],
	},
	omp: {
		wrappers: [],
		setup: [createOmpExtension],
		teardown: [removeOmpExtension],
	},
	pi: {
		wrappers: [],
		setup: [createPiExtension],
		teardown: [removePiExtension],
	},
	"cursor-agent": {
		wrappers: [createCursorAgentWrapper],
		setup: [createCursorHookScript, createCursorHooksJson],
		teardown: [removeCursorManagedHooks],
	},
	gemini: {
		wrappers: [createGeminiWrapper],
		setup: [createGeminiHookScript, createGeminiSettingsJson],
		teardown: [removeGeminiManagedHooks],
	},
	mastracode: {
		wrappers: [createMastraWrapper],
		setup: [createMastraHooksJson],
		teardown: [removeMastraManagedHooks],
	},
	kimi: {
		wrappers: [createKimiWrapper],
		setup: [createKimiConfigToml],
		teardown: [removeKimiManagedHooks],
	},
	grok: {
		wrappers: [createGrokWrapper],
		setup: [createGrokHooksJson, createGrokConfigToml],
		teardown: [removeGrokManagedHooks],
	},
	copilot: {
		wrappers: [createCopilotWrapper],
		setup: [createCopilotHookScript],
	},
	vibe: {
		wrappers: [createVibeWrapper],
		setup: [createVibeHooksToml],
		teardown: [removeVibeManagedHooks],
	},
	devin: {
		wrappers: [createDevinWrapper],
		setup: [createDevinConfigJson],
		teardown: [removeDevinManagedHooks],
	},
	muse: {
		wrappers: [createMuseWrapper],
		setup: [createMuseManagedHooksFile, createMuseSettingsJson],
		teardown: [removeMuseManagedHooks],
	},
	ufo: {
		wrappers: [createUfoWrapper],
		setup: [],
	},
	agy: {
		wrappers: [createAgyWrapper],
		setup: [createAgyHooksJson],
		teardown: [removeAgyManagedHooks],
	},
};

/**
 * One bad $HOME state (permissions, a config another tool corrupted) must not
 * break app boot or block the remaining agents' setup — isolate every action.
 */
export function runSetupAction(label: string, action: () => void): boolean {
	try {
		action();
		return true;
	} catch (error) {
		console.warn(`[agent-setup] ${label} failed:`, error);
		return false;
	}
}

function runAgentActions(
	agentId: string,
	actions: readonly (() => void)[] | undefined,
	failed: string[],
): void {
	for (const action of actions ?? []) {
		const label = `${agentId}:${action.name || "action"}`;
		if (!runSetupAction(label, action)) failed.push(label);
	}
}

function warnOnFailures(failed: string[]): void {
	if (failed.length > 0) {
		console.warn(
			`[agent-setup] ${failed.length} setup action(s) failed: ${failed.join(", ")}`,
		);
	}
}

interface SetupAgentCapabilitiesOptions {
	/**
	 * Agents whose hook integration the user disabled. Their wrappers still
	 * refresh, and their teardown actions run instead of setup, actively
	 * reaping entries written by older app versions or while the toggle
	 * changed offline.
	 */
	disabledAgentIds?: readonly string[];
	/** Skills the user disabled; withheld from provisioning and reaped. */
	disabledSkillIds?: readonly string[];
}

export function setupAgentCapabilities({
	disabledAgentIds = [],
	disabledSkillIds = [],
}: SetupAgentCapabilitiesOptions = {}): void {
	const disabled = new Set(disabledAgentIds);
	const failed: string[] = [];
	for (const [label, action] of BOOTSTRAP_SETUP) {
		if (!runSetupAction(label, action)) failed.push(label);
	}

	// Async fire-and-forget: every fs mutation inside is individually
	// try/caught and logged, so nothing can reject unhandled, and boot never
	// blocks on skill provisioning.
	if (
		!runSetupAction(
			"managed-skills",
			() => void createManagedSkills({ disabledSkills: disabledSkillIds }),
		)
	) {
		failed.push("managed-skills");
	}

	for (const target of AGENT_SETUP_TARGETS) {
		const definition = AGENT_SETUP_DEFINITIONS[target.id];
		runAgentActions(target.id, definition.wrappers, failed);
		runAgentActions(
			target.id,
			disabled.has(target.id) ? definition.teardown : definition.setup,
			failed,
		);
	}

	warnOnFailures(failed);
}

/**
 * Re-run setup for one agent. Bootstrap actions run first because per-agent
 * hooks reference the shared notify script — without them the per-agent setup
 * isn't self-sufficient. Returns `false` for unknown ids.
 */
export function setupSingleAgent(agentId: string): boolean {
	const definition = AGENT_SETUP_DEFINITIONS[agentId as AgentSetupTargetId];
	if (!definition) return false;
	const failed: string[] = [];
	for (const [label, action] of BOOTSTRAP_SETUP) {
		if (!runSetupAction(label, action)) failed.push(label);
	}
	// Re-adding/re-enabling one agent used to incidentally refresh managed
	// skills too (it was part of BOOTSTRAP_SETUP); keep that behavior now
	// that it's split out.
	if (
		!runSetupAction(
			"managed-skills",
			() =>
				void createManagedSkills({ disabledSkills: resolveDisabledSkillIds() }),
		)
	) {
		failed.push("managed-skills");
	}
	runAgentActions(agentId, definition.wrappers, failed);
	runAgentActions(agentId, definition.setup, failed);
	warnOnFailures(failed);
	return true;
}

/**
 * Refreshes one agent's wrapper and removes its Superset footprint from its
 * global config. Returns `false` for unknown ids; `true` even when the agent
 * has no teardown actions (no global footprint to remove).
 */
export function teardownSingleAgent(agentId: string): boolean {
	const definition = AGENT_SETUP_DEFINITIONS[agentId as AgentSetupTargetId];
	if (!definition) return false;
	const failed: string[] = [];
	runAgentActions(agentId, definition.wrappers, failed);
	runAgentActions(agentId, definition.teardown, failed);
	warnOnFailures(failed);
	return true;
}
