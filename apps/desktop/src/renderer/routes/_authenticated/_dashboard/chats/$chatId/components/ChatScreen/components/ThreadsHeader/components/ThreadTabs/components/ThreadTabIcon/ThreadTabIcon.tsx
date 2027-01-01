import type { ThreadStatus } from "@superset/chats-core";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import type { IconType } from "react-icons";
import { LuCircleDashed, LuLoaderCircle } from "react-icons/lu";

interface ThreadTabIconProps {
	status: ThreadStatus;
	/** Where the thread comes from. */
	icon: IconType;
}

/** A thread's state while something goes on in it, and else where it comes from. */
export function ThreadTabIcon({ status, icon: Icon }: ThreadTabIconProps) {
	return (
		<span
			aria-hidden="true"
			className="flex size-3.5 shrink-0 items-center justify-center"
		>
			{status === "running" ? (
				<SpinningIcon icon={LuLoaderCircle} className="size-3.5 animate-spin" />
			) : status === "needsYou" ? (
				<span className="size-2 rounded-full bg-highlight" />
			) : status === "waiting" ? (
				<LuCircleDashed className="size-3.5" />
			) : (
				<Icon className="size-3.5" />
			)}
		</span>
	);
}
