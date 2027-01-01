import { useLingui } from "@lingui/react/macro";
import { environmentSetupAgentPrompt } from "@superset/shared/environment-setup-prompt";
import { env } from "@/lib/env";
import {
	DEFAULT_AGENT_ID,
	useNewSessionPreferencesStore,
} from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useIsCloudAgentEnabled } from "@/screens/(authenticated)/(home)/hooks/useIsCloudAgentEnabled";
import { useCreateCloudWorkspace } from "@/screens/(authenticated)/hooks/useCreateCloudWorkspace";

/** Opens a workspace on the new environment, with an agent that sets it up. */
export function useStartSetupAgent() {
	const { t } = useLingui();
	const createCloudWorkspace = useCreateCloudWorkspace();
	const isCloudAgentEnabled = useIsCloudAgentEnabled();
	const agentId = useNewSessionPreferencesStore((state) => state.agentId);

	return (
		environment: { id: string; name: string },
		{ show }: { show: "replace" | "background" },
	) => {
		const { name } = environment;
		const url = new URL(
			`/environments/${environment.id}`,
			env.EXPO_PUBLIC_WEB_URL,
		).toString();
		return createCloudWorkspace.mutateAsync({
			name: t({ message: `Set up ${environment.name}` }),
			branch: null,
			environmentId: environment.id,
			agent: isCloudAgentEnabled(agentId) ? agentId : DEFAULT_AGENT_ID,
			model: null,
			effort: null,
			message: { text: environmentSetupAgentPrompt(url), attachments: [] },
			attachmentFileIds: [],
			isAppPrompt: true,
			show,
			describeFailure: (reason) =>
				t({
					message: `Saved ${name}, but its setup workspace could not start: ${reason}`,
				}),
			source: "mobile_environment_setup",
		});
	};
}
