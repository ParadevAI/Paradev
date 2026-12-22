import type { AgentAccountMethod } from "./components/AgentAccountStep/types";

export type CloudOnboardingStep = "github" | "account";

/** A step, or the welcome screen shown before the steps. */
export type CloudOnboardingScreen = CloudOnboardingStep | "welcome";

export interface AddedAgentAccount {
	agent: string;
	method: AgentAccountMethod;
}
