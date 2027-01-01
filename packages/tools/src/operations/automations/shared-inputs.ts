import { isWellFormedOptionId } from "@superset/shared/agent-models";
import { CLOUD_AGENT_IDS } from "@superset/shared/cloud-agent-launch";
import { z } from "zod";

export const automationAgentDescription = `On a host, pass a preset id or agent instance UUID from Settings > Terminal > Terminal scripts. In the cloud, pass a preset id from ${CLOUD_AGENT_IDS.join(", ")}. For Grok, reuse a cloud workspace where you signed in.`;

export const automationIdInput = z.string().uuid().describe("Automation UUID.");

export const automationModelInput = z
	.string()
	.refine(isWellFormedOptionId, "Invalid model id")
	.nullish()
	.describe(
		"Model id for the selected agent. Null uses the agent default. Changing the agent clears the previous model unless you supply a new one. With a model selected, only a live chat using that model can continue.",
	);
