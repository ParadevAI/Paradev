import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useNavigate } from "@tanstack/react-router";
import { useDevWorkspaceCreator } from "renderer/hooks/useDevWorkspaceCreator";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";

/** Opens the chat where a Dev was asked to make this workspace. */
export function DevChatLink({ workspaceId }: { workspaceId: string }) {
	const navigate = useNavigate();
	const creator = useDevWorkspaceCreator(workspaceId);
	const chatId = creator?.chatId;
	if (!creator || !chatId) return null;
	return (
		<Button
			variant="outline"
			size="sm"
			className="w-full h-7 text-xs gap-1.5"
			onClick={() =>
				void navigate({ to: "/chats/$chatId", params: { chatId } })
			}
		>
			<DevFace devId={creator.devId} size={14} />
			<Trans>Open the Dev's chat</Trans>
		</Button>
	);
}
