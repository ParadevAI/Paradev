import { useLingui } from "@lingui/react/macro";
import type { SessionConfigOption } from "@superset/chat/protocol";
import { isWellFormedOptionId } from "@superset/shared/agent-models";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import { useLaunchModelCatalogs } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/hooks/useLaunchModelCatalogs";

export function useAutomationModels(
	agents: AgentSelectAgent[],
	selectedAgent: string,
	draft: {
		model: string | null;
		v2WorkspaceId: string | null;
		v2ProjectId: string | null;
	},
	hostId: string | null,
	readOnly: boolean,
) {
	const { t } = useLingui();
	const hostUrl = useHostUrl(hostId);
	const { choices } = useLaunchModelCatalogs({
		agents,
		selectedAgent,
		hostUrl: readOnly ? null : hostUrl,
		workspaceId: draft.v2WorkspaceId ?? undefined,
		projectId: draft.v2ProjectId ?? undefined,
	});
	const defaultModel = { id: "", label: t({ message: "Default model" }) };
	const modelAgents = choices.map((choice) => ({
		...choice,
		models: [
			defaultModel,
			...choice.models.filter((model) => isWellFormedOptionId(model.id)),
		],
	}));
	const models = modelAgents.find((choice) => choice.presetId === selectedAgent)
		?.models ?? [defaultModel];
	const configOptions: SessionConfigOption[] = [
		{
			id: "model",
			category: "model",
			label: draft.model ?? defaultModel.label,
			currentValue: draft.model ?? defaultModel.id,
			options: models,
		},
	];
	return { modelAgents, configOptions };
}
