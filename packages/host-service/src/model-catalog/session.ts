import { presetForAcpHarness } from "@superset/chat/core";
import type { ChatRuntime } from "@superset/chat-runtime";
import {
	type AgentModelCatalog,
	runtimeDefaultOption,
} from "@superset/shared/agent-models";
import { enrichModels } from "./metadata";

type Session = Pick<
	NonNullable<ReturnType<ChatRuntime["live"]["get"]>>,
	"scopeId" | "harness" | "state"
>;
export function sessionModelCatalog(
	session: Session | null,
	workspaceId: string | undefined,
): AgentModelCatalog | undefined {
	if (
		!session ||
		session.state.status === "dead" ||
		session.scopeId !== workspaceId
	)
		return undefined;
	const modelOption = session.state.configOptions?.find(
		(option) => option.category === "model",
	);
	const effortOption = session.state.configOptions?.find(
		(option) => option.category === "thought_level",
	);
	const defaultEfforts = effortOption?.options.length
		? effortOption.options.map(({ id, label }) => ({ id, label }))
		: undefined;
	const models =
		defaultEfforts && modelOption?.currentValue
			? modelOption.options.map((entry) =>
					entry.id === modelOption.currentValue
						? { ...entry, efforts: entry.efforts ?? defaultEfforts }
						: entry,
				)
			: modelOption?.options;
	return {
		models: enrichModels(
			models ?? [],
			presetForAcpHarness(session.harness) ?? session.harness,
		),
		availability: models ? "reported" : "unknown",
		...(modelOption
			? {
					defaultModel: runtimeDefaultOption(
						modelOption.options,
						modelOption.currentValue,
					),
				}
			: {}),
		...(effortOption
			? {
					defaultEffort: runtimeDefaultOption(
						effortOption.options,
						effortOption.currentValue,
					),
				}
			: {}),
		...(defaultEfforts ? { defaultEfforts } : {}),
	};
}
