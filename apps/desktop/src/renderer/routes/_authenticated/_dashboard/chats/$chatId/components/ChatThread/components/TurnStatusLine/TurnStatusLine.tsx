import { useLingui } from "@lingui/react/macro";
import { LuCircleAlert } from "react-icons/lu";
import { WorkingLine } from "../../../TurnBlocks/components/WorkingLine";

export type TurnStatus = "working" | "failed";

interface TurnStatusLineProps {
	/** The Dev's name; empty when the chat no longer has it. */
	name: string;
	status: TurnStatus;
}

/** What a chat member sees of a Dev's turn: that it is working or failed, and not what it did. */
export function TurnStatusLine({ name, status }: TurnStatusLineProps) {
	const { t } = useLingui();
	const dev = name || t({ message: "The Dev" });
	if (status === "working") {
		return <WorkingLine label={t({ message: `${dev} is working…` })} />;
	}
	return (
		<output className="flex items-center gap-2 py-0.5 text-sm text-muted-foreground">
			<LuCircleAlert
				className="size-3.5 shrink-0 text-destructive"
				aria-hidden="true"
			/>
			<span>{t({ message: `${dev} couldn't finish` })}</span>
		</output>
	);
}
