import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import {
	CHATGPT_PROVIDER,
	isManualSignIn,
} from "@superset/shared/agent-credentials";
import type { AgentCredential } from "@/screens/(authenticated)/hooks/useAgentCredentials";

export function credentialSummary(
	credential: Pick<AgentCredential, "accountLabel" | "kind" | "provider">,
): string {
	if (isManualSignIn(credential)) return i18n._(msg({ message: "Manual" }));
	if (credential.accountLabel) return credential.accountLabel;
	if (credential.provider === CHATGPT_PROVIDER) return "ChatGPT";
	if (credential.provider === "gateway") return "Vercel AI Gateway";
	return credential.kind === "api_key"
		? i18n._(msg({ message: "API key" }))
		: i18n._(msg({ message: "Subscription" }));
}
