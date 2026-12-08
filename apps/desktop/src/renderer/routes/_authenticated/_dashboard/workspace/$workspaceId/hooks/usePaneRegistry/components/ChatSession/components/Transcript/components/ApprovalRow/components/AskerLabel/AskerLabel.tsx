import { Trans } from "@lingui/react/macro";
import { Bot } from "lucide-react";
import { BreakAtSeparators } from "../../../BreakAtSeparators";

export function AskerLabel({ name: asker }: { name: string }) {
	const name = <BreakAtSeparators text={asker} />;
	return (
		<span className="flex items-center gap-1.5 px-1 text-muted-foreground text-xs">
			<Bot className="size-3.5 shrink-0 text-muted-foreground" />
			<span className="min-w-0 break-words">
				<Trans>{name} asks</Trans>
			</span>
		</span>
	);
}
