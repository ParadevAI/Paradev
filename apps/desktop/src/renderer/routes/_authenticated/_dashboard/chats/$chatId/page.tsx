import { createFileRoute } from "@tanstack/react-router";
import { useCallback } from "react";
import { ChatScreen } from "./components/ChatScreen";

export const Route = createFileRoute(
	"/_authenticated/_dashboard/chats/$chatId/",
)({
	component: ChatPage,
	validateSearch: (
		search: Record<string, unknown>,
	): { task?: string; thread?: string } => ({
		...(typeof search.task === "string" ? { task: search.task } : {}),
		...(typeof search.thread === "string" ? { thread: search.thread } : {}),
	}),
});

function ChatPage() {
	const { chatId } = Route.useParams();
	const { task, thread } = Route.useSearch();
	const navigate = Route.useNavigate();
	// The same link must work again after the person closes the thread's tab.
	const forgetThread = useCallback(
		() =>
			void navigate({
				search: ({ task }) => (task ? { task } : {}),
				replace: true,
			}),
		[navigate],
	);
	return (
		<ChatScreen
			key={`${chatId}:${task ?? ""}`}
			chatId={chatId}
			initialTaskId={task}
			linkedThreadId={thread}
			onThreadShown={forgetThread}
		/>
	);
}
