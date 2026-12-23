import { Trans, useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	openingEvent,
	type Thread,
} from "@superset/chats-core";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { LuInfo, LuZap } from "react-icons/lu";
import { triggerProvider } from "../../../../utils/describeTrigger";

const Line = ({
	icon: Icon,
	children,
}: {
	icon: IconType;
	children: ReactNode;
}) => (
	<div className="flex items-start justify-center gap-1.5 px-8 pt-3 pb-1 text-center text-muted-foreground text-xs">
		<Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
		<p className="min-w-0 break-words">{children}</p>
	</div>
);

interface ThreadOriginProps {
	state: ChatState;
	thread: Thread;
}

/** What started a thread: the trigger and what came in, with a link to the original, or who did. */
export function ThreadOrigin({ state, thread }: ThreadOriginProps) {
	const { t } = useLingui();
	if (thread.automationId) {
		const event = openingEvent(state, thread);
		if (!event) {
			return (
				<Line icon={LuZap}>
					<Trans>A trigger started this thread</Trans>
				</Line>
			);
		}
		const app = triggerProvider(event.source)?.label;
		return (
			<Line icon={LuZap}>
				{[event.automationName, event.title].filter(Boolean).join(" · ")}
				{event.url && (
					<>
						{" · "}
						<a
							href={event.url}
							target="_blank"
							rel="noreferrer"
							className="font-medium text-foreground/85 hover:underline"
						>
							{app
								? t({ message: `Open in ${app}` })
								: t({ message: "Open the original" })}
						</a>
					</>
				)}
			</Line>
		);
	}
	if (thread.createdBy === state.meId) {
		return (
			<Line icon={LuInfo}>
				<Trans>You started this thread</Trans>
			</Line>
		);
	}
	const name =
		(thread.createdByDevId
			? state.devs[thread.createdByDevId]?.name
			: state.members[thread.createdBy ?? ""]?.name) ??
		t({ message: "Someone" });
	return (
		<Line icon={LuInfo}>
			<Trans>{name} started this thread</Trans>
		</Line>
	);
}
