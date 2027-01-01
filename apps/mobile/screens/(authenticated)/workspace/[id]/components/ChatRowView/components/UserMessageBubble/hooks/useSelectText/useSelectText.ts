import { useRouter } from "expo-router";
import { useMessageWorkspace } from "@/components/ai-elements/message-workspace";
import { useSelectTextStore } from "../../../../../../stores/selectTextStore";

/** Opens a sheet to copy a part of a text. Null outside a workspace, which the sheet belongs to. */
export function useSelectText(): ((text: string) => void) | null {
	const router = useRouter();
	const workspaceId = useMessageWorkspace()?.workspaceId;
	if (!workspaceId) return null;
	return (text) => {
		useSelectTextStore.getState().open(text);
		router.push({
			pathname: "/workspace/[id]/select-text",
			params: { id: workspaceId },
		});
	};
}
