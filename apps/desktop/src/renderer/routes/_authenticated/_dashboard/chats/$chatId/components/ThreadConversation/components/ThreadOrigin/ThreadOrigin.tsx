import { Trans, useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	openingEvent,
	type Thread,
} from "@superset/chats-core";
import { LuInfo, LuZap } from "react-icons/lu";
import { triggerProvider } from "../../../../utils/describeTrigger";
import { OriginLine } from "./components/OriginLine";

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
				<OriginLine icon={LuZap}>
					<Trans>A trigger started this thread</Trans>
				</OriginLine>
			);
		}
		const app = triggerProvider(event.source)?.label;
		return (
			<OriginLine icon={LuZap}>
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
			</OriginLine>
		);
	}
	if (thread.createdBy === state.meId) {
		return (
			<OriginLine icon={LuInfo}>
				<Trans>You started this thread</Trans>
			</OriginLine>
		);
	}
	const name =
		(thread.createdByDevId
			? state.devs[thread.createdByDevId]?.name
			: state.members[thread.createdBy ?? ""]?.name) ??
		t({ message: "Someone" });
	return (
		<OriginLine icon={LuInfo}>
			<Trans>{name} started this thread</Trans>
		</OriginLine>
	);
}
