import { useEffect, useRef } from "react";
import { track } from "renderer/lib/analytics";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function useChatOnForNewUser(isNewUser: boolean) {
	const utils = cloudTrpc.useUtils();
	const { mutate } = cloudTrpc.userSettings.update.useMutation({
		onSuccess: (next) => {
			utils.userSettings.get.setData(undefined, next);
			track("onboarding_agent_mode_selected", {
				mode: "chat",
				source: "default",
				choice_shown: false,
			});
		},
	});
	const saved = useRef(false);
	useEffect(() => {
		if (!isNewUser || saved.current) return;
		saved.current = true;
		mutate({ experimentalChat: true });
	}, [isNewUser, mutate]);
}
