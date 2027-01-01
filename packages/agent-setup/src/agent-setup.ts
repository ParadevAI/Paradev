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
import { createCodexImageScript } from "./codex-image-hook";
import { resolveDisabledSkillIds } from "./disabled-skills";
import { createManagedSkills } from "./managed-skills";
import { createNotifyScript } from "./notify-hook";

type LabeledAction = readonly [label: string, action: () => void];

/** Shared prerequisites: per-agent hooks reference these scripts. */
const BOOTSTRAP_SETUP: readonly LabeledAction[] = [
	["cleanup-global-opencode-plugin", cleanupGlobalOpenCodePlugin],
	["notify-script", createNotifyScript],
	["artifact-guard-script", createArtifactGuardScript],
	["codex-image-script", createCodexImageScript],
];

interface AgentSetupDefinition {
	/** Writers that (re)register the agent's Superset integration. */
	setup: readonly (() => void)[];
	/**
	 * Writes the agent's wrapper under ~/.paradev/bin. It runs whether or not
	 * the agent's hooks are enabled: Paradev terminals put that directory
	 * first in PATH, so a disabled agent still launches through its wrapper,
	 * and one left at an old version keeps that version's bugs (a Codex
	 * wrapper that resolved itself as the real binary looped forever).
	 */
	wrapper?: () => void;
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
		setup: [createAmpPlugin],
		wrapper: createAmpWrapper,
		teardown: [removeAmpPlugin],
	},
	claude: {
		setup: [createClaudeSettingsJson],
		wrapper: createClaudeWrapper,
		teardown: [removeClaudeManagedHooks],
	},
	codex: {
		setup: [createCodexHooksJson],
		wrapper: createCodexWrapper,
		teardown: [removeCodexManagedHooks],
	},
	droid: {
		setup: [createDroidSettingsJson],
		wrapper: createDroidWrapper,
		teardown: [removeDroidManagedHooks],
	},
	opencode: {
		setup: [createOpenCodePlugin, createOpenCodeTuiPlugin],
		wrapper: createOpenCodeWrapper,
		teardown: [removeOpenCodeTuiPlugin],
	},
	omp: {
		setup: [createOmpExtension],
		teardown: [removeOmpExtension],
	},
	pi: {
		setup: [createPiExtension],
		teardown: [removePiExtension],
	},
	"cursor-agent": {
		setup: [createCursorHookScript, createCursorHooksJson],
		wrapper: createCursorAgentWrapper,
		teardown: [removeCursorManagedHooks],
	},
	gemini: {
		setup: [createGeminiHookScript, createGeminiSettingsJson],
		wrapper: createGeminiWrapper,
		teardown: [removeGeminiManagedHooks],
	},
	mastracode: {
		setup: [createMastraHooksJson],
		wrapper: createMastraWrapper,
		teardown: [removeMastraManagedHooks],
	},
	kimi: {
		setup: [createKimiConfigToml],
		wrapper: createKimiWrapper,
		teardown: [removeKimiManagedHooks],
	},
	grok: {
		setup: [createGrokHooksJson, createGrokConfigToml],
		wrapper: createGrokWrapper,
		teardown: [removeGrokManagedHooks],
	},
	copilot: {
		setup: [createCopilotHookScript],
		wrapper: createCopilotWrapper,
	},
	vibe: {
		setup: [createVibeHooksToml],
		wrapper: createVibeWrapper,
		teardown: [removeVibeManagedHooks],
	},
	devin: {
		setup: [createDevinConfigJson],
		wrapper: createDevinWrapper,
		teardown: [removeDevinManagedHooks],
	},
	muse: {
		setup: [createMuseManagedHooksFile, createMuseSettingsJson],
		wrapper: createMuseWrapper,
		teardown: [removeMuseManagedHooks],
	},
	ufo: {
		setup: [],
		wrapper: createUfoWrapper,
	},
	agy: {
		setup: [createAgyHooksJson],
		wrapper: createAgyWrapper,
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

/** Runs the agent's setup, or its teardown when its hooks are disabled, then its wrapper. */
export function provisionAgent(
	agentId: AgentSetupTargetId,
	hooksEnabled: boolean,
	failed: string[],
): void {
	const definition = AGENT_SETUP_DEFINITIONS[agentId];
	runAgentActions(
		agentId,
		hooksEnabled ? definition.setup : definition.teardown,
		failed,
	);
	if (definition.wrapper) {
		runAgentActions(agentId, [definition.wrapper], failed);
	}
}

interface SetupAgentCapabilitiesOptions {
	/**
	 * Agents whose hook integration the user disabled. Their teardown actions
	 * run instead of setup, actively reaping entries written by older app
	 * versions or while the toggle changed offline.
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
		provisionAgent(target.id, !disabled.has(target.id), failed);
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
	provisionAgent(agentId as AgentSetupTargetId, true, failed);
	warnOnFailures(failed);
	return true;
}

/**
 * Removes one agent's Superset footprint from its global config. Returns
 * `false` for unknown ids; `true` even when the agent has no teardown
 * actions (no global footprint to remove).
 */
export function teardownSingleAgent(agentId: string): boolean {
	const definition = AGENT_SETUP_DEFINITIONS[agentId as AgentSetupTargetId];
	if (!definition) return false;
	const failed: string[] = [];
	runAgentActions(agentId, definition.teardown, failed);
	warnOnFailures(failed);
	return true;
}
