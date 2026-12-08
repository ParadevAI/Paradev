import type { AgentAccountMethod } from "./components/AgentAccountStep/types";

export type CloudOnboardingStep = "github" | "account";

export interface AddedAgentAccount {
	agent: string;
	method: AgentAccountMethod;
}
