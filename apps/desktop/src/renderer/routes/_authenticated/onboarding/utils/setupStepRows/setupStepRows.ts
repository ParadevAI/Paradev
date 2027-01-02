import {
	CODING_AGENT_IDS,
	type CodingAgentId,
} from "../../../components/CodingAgentSetup/constants";

export type SetupStepAgent = CodingAgentId;

export const SETUP_STEP_AGENTS = CODING_AGENT_IDS;

export interface SetupStepRows extends Record<SetupStepAgent, boolean> {
	git: boolean;
	gitHub: boolean;
}

type InstallStatus = { installed: boolean } | undefined;

export interface SetupStepStatus
	extends Partial<Record<SetupStepAgent, InstallStatus>> {
	/** Undefined when detection failed; never blocks on an unknown. */
	git: InstallStatus;
	gh: { installed: boolean; authenticated: boolean } | undefined;
	platform: string;
}

/**
 * Each row shows only when that tool is missing. One coding agent is enough,
 * so the agent rows show only when none are installed. The Git row installs
 * Apple's Command Line Tools and Paradev installs agents itself only on a Mac,
 * so those rows are macOS only; elsewhere the project step says Git is missing.
 */
export function setupStepRows({
	git,
	gh,
	platform,
	...agents
}: SetupStepStatus): SetupStepRows {
	const noAgent =
		platform === "darwin" &&
		SETUP_STEP_AGENTS.every((agent) => agents[agent]?.installed === false);
	return {
		git: platform === "darwin" && git?.installed === false,
		gitHub: gh !== undefined && !(gh.installed && gh.authenticated),
		claude: noAgent,
		codex: noAgent,
		grok: noAgent,
	};
}

export function needsSetupStep(rows: SetupStepRows): boolean {
	return Object.values(rows).some(Boolean);
}

/** The agent rows still worth a skip warning: none once any agent is installed. */
export function agentsStillMissing(
	rows: SetupStepRows,
	status: Pick<SetupStepStatus, SetupStepAgent>,
): SetupStepAgent[] {
	if (SETUP_STEP_AGENTS.some((agent) => status[agent]?.installed)) return [];
	return SETUP_STEP_AGENTS.filter((agent) => rows[agent]);
}
