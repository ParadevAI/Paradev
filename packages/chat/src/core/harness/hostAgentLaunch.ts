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
	updateRequired: string,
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
		if (!supported) throw new Error(updateRequired);
	}
	return {
		chatHarness,
		model: model ?? undefined,
		effort: effort ?? undefined,
		mode: mode ?? undefined,
	};
}
