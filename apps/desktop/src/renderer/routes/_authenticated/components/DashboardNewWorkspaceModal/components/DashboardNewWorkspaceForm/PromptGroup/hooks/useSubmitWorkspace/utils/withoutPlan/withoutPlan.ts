import { splitInvocation } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/components/Composer/utils/commandArgs";
import { PLAN_ID } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/components/Composer/utils/planControl";

/** The draft keeps the typed `/plan`, so a failed launch gives it back as written. */
export function withoutPlan(typed: string): string {
	const invocation = splitInvocation(typed);
	return invocation?.name === PLAN_ID ? invocation.args : typed;
}
