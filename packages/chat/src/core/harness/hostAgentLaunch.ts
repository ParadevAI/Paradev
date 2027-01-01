import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { acpHarnessForPreset } from "./harness";

type Capabilities = (input: {
	agent: string;
}) => Promise<{ supported: boolean }>;

export async function hostAgentLaunch(
	{
		presetId,
		chat,
		model,
		effort,
		mode,
	}: {
		presetId: string | null | undefined;
		chat: boolean;
		model?: string | null;
		effort?: string | null;
		mode?: string | null;
	},
	capabilities: Capabilities | undefined,
) {
	const chatHarness = chat ? acpHarnessForPreset(presetId) : undefined;
	if (
		presetId === "grok" &&
		capabilities &&
		(chatHarness || model || effort || mode)
	) {
		const { supported } = await capabilities({ agent: presetId }).catch(
			(error) => {
				if (!isMissingProcedureError(error)) throw error;
				return { supported: false };
			},
		);
		// Grok model and effort flags shipped with its chat harness. Older
		// hosts reject either override even on a terminal launch.
		if (!supported)
			return {
				chatHarness: undefined,
				model: undefined,
				effort: undefined,
				mode: undefined,
			};
	}
	return {
		chatHarness,
		model: model ?? undefined,
		effort: effort ?? undefined,
		mode: mode ?? undefined,
	};
}
