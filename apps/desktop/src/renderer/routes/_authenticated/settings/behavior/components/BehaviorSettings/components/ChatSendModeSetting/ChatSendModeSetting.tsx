import { Trans, useLingui } from "@lingui/react/macro";
import type { ChatSendMode } from "@superset/db/schema";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useChatSendMode } from "renderer/hooks/useChatSendMode";
import { formatHotkeyDisplay, PLATFORM } from "renderer/hotkeys";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";

const OTHER_SEND_KEYS = formatHotkeyDisplay(
	PLATFORM === "mac" ? "meta+enter" : "ctrl+enter",
	PLATFORM,
).text;

export function ChatSendModeSetting() {
	const { t } = useLingui();
	const searchQuery = useSettingsSearchQuery();
	const savedMode = useChatSendMode();
	const utils = cloudTrpc.useUtils();
	const updateSettings = cloudTrpc.userSettings.update.useMutation({
		onSuccess: (settings) =>
			utils.userSettings.get.setData(undefined, settings),
		onError: () =>
			toast.error(t({ message: "Couldn't update the follow-up setting" })),
	});
	const mode =
		(updateSettings.isPending && updateSettings.variables.chatSendMode) ||
		savedMode;

	return (
		<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4">
			<div className="min-w-0 flex-1 basis-64 space-y-0.5">
				<Label htmlFor="chat-send-mode" className="text-sm font-medium">
					<HighlightText
						text={t({ message: "Follow-up messages" })}
						query={searchQuery}
					/>
				</Label>
				<p className="text-xs text-muted-foreground">
					<HighlightText
						text={`${t({
							message:
								"Steer sends a follow-up into the turn in progress. Queue holds it until the turn ends.",
						})} ${t({ message: `${OTHER_SEND_KEYS} does the opposite.` })}`}
						query={searchQuery}
					/>
				</p>
			</div>
			<Select
				value={mode}
				disabled={updateSettings.isPending}
				onValueChange={(value) =>
					updateSettings.mutate({ chatSendMode: value as ChatSendMode })
				}
			>
				<SelectTrigger id="chat-send-mode" className="w-[180px]">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="steer">
						<Trans>Steer</Trans>
					</SelectItem>
					<SelectItem value="queue">
						<Trans>Queue</Trans>
					</SelectItem>
				</SelectContent>
			</Select>
		</div>
	);
}
