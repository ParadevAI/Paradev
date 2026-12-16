import {
	type AgentModelCatalog,
	type RouterModelPresetId,
	uniqueModels,
} from "@superset/shared/agent-models";
import { z } from "zod";
import { callRouter, type RouterCaller } from "./client";

const PATHS: Record<RouterModelPresetId, string> = {
	claude: "/claude/v1/models?limit=1000",
};

const listSchema = z.object({
	data: z.array(
		z.object({
			id: z.string().min(1),
			display_name: z.string().optional(),
		}),
	),
});

/** The releases the provider lists for the person's account, through the router. */
export async function listRouterModels(
	target: RouterCaller,
	agent: RouterModelPresetId,
): Promise<AgentModelCatalog> {
	const { data } = listSchema.parse(
		await callRouter<unknown>(target, PATHS[agent]),
	);
	return {
		availability: "reported",
		models: uniqueModels(
			data.map((model) => ({
				id: model.id,
				label: model.display_name?.replace(/^Claude\s+/, "") || model.id,
			})),
		),
	};
}
