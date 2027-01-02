import { useLingui } from "@lingui/react/macro";
import type { Support } from "../../agents";

const MARKS: Record<Support, { glyph: string; className: string }> = {
	yes: { glyph: "●", className: "text-(color:--tty-green)" },
	partial: { glyph: "◐", className: "text-(color:--tty-yellow)" },
	no: { glyph: "·", className: "text-(color:--tty-dim)" },
};

interface SupportMarkProps {
	support: Support;
	withName?: boolean;
}

export function SupportMark({ support, withName }: SupportMarkProps) {
	const { t } = useLingui();
	const { glyph, className } = MARKS[support];

	return (
		<>
			<span
				aria-hidden="true"
				className={`inline-block w-[2ch] text-center ${className}`}
			>
				{glyph}
			</span>
			<span className={withName ? "" : "sr-only"}>
				{support === "yes"
					? t({ message: "yes", context: "answer in a table" })
					: support === "partial"
						? t({ message: "partly", context: "answer in a table" })
						: t({ message: "no", context: "answer in a table" })}
			</span>
		</>
	);
}
