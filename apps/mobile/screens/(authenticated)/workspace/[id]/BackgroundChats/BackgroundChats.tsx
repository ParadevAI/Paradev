import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect } from "react";
import { useSession } from "@/lib/auth/client";
import {
	backgroundChats,
	useBackgroundChatsStore,
} from "../stores/backgroundChatsStore";
import { usePendingPromptsStore } from "../stores/pendingPromptsStore";
import { BackgroundChat } from "./components/BackgroundChat";
import { DeletedWorkspaceCheck } from "./components/DeletedWorkspaceCheck";
import { keepSavedPrompts } from "./utils/keepSavedPrompts";

/**
 * Sends what a chat still had waiting when its screen closed: a workspace that
 * was waking, a chat being checked or resumed. Unsent prompts are saved, so a
 * new start of the app sends them too.
 */
export function BackgroundChats() {
	const userId = useSession().data?.user.id;
	useEffect(() => {
		if (userId) return keepSavedPrompts(AsyncStorage, userId);
	}, [userId]);
	const pending = usePendingPromptsStore((state) => state.bySession);
	const withScreen = usePendingPromptsStore((state) => state.withScreen);
	const background = useBackgroundChatsStore();
	const chats = backgroundChats(pending, background, withScreen);
	const unshown = Object.entries(pending).filter(
		([sessionId]) => !background.shownCount[sessionId],
	);
	return (
		<>
			{unshown.map(([sessionId, prompts]) =>
				prompts[0] ? (
					<DeletedWorkspaceCheck
						key={sessionId}
						sessionId={sessionId}
						workspaceId={prompts[0].workspaceId}
					/>
				) : null,
			)}
			{chats.map(({ sessionId, workspaceId, leftAt }) => (
				<BackgroundChat
					key={sessionId}
					leftAt={leftAt}
					sessionId={sessionId}
					workspaceId={workspaceId}
				/>
			))}
		</>
	);
}
