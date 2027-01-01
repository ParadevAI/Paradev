import { ChangesPane } from "./components/ChangesPane";
import { ChatPane } from "./components/ChatPane";
import { WorkspaceList } from "./components/WorkspaceList";

export function AppWindow() {
	return (
		<div
			aria-hidden="true"
			className="-mr-6 flex h-[27rem] select-none overflow-hidden rounded-tl-xl border-border border-t border-l bg-[#0b0b0b] text-[13px] leading-5 max-sm:[mask-image:linear-gradient(#000_75%,transparent)] sm:mr-0 sm:h-[39rem] sm:rounded-xl sm:border"
		>
			<WorkspaceList />
			<ChatPane />
			<ChangesPane />
		</div>
	);
}
