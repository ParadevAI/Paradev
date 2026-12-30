import { PlayOnView } from "../PlayOnView";
import { SessionChat } from "./components/SessionChat";
import { SessionSidebar } from "./components/SessionSidebar";

export function AppSection() {
	return (
		<section
			id="how-it-works"
			className="relative z-10 scroll-mt-16 bg-background pt-14 pb-10 lg:pt-[6.5rem]"
		>
			<PlayOnView
				aria-hidden
				className="line-shell flex h-[37.5rem] overflow-hidden rounded-xl bg-[#0d0d0d] [--foreground:#fff] text-[0.8125rem] text-[#e8e8e8] shadow-[0_40px_80px_-24px_#0006,0_8px_24px_#0002] select-none 2xl:h-[50rem]"
			>
				<SessionSidebar />
				<SessionChat />
			</PlayOnView>
		</section>
	);
}
