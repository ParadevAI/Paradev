import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { launchPresetIdOf } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/hooks/useLaunchModelCatalogs";

/** Where an agent's picks are saved: its own entry when it chats as another agent's preset. */
export function savedChoiceKeyOf(agent: AgentSelectAgent): string {
	const launchPresetId = launchPresetIdOf(agent, false);
	return launchPresetIdOf(agent, true) === launchPresetId
		? launchPresetId
		: agent.id;
}
