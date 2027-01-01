import { useLingui } from "@lingui/react/macro";

/** Raw output under an action card, for the person who wants to read it. */
export function ActionCardDetails({ text }: { text: string }) {
	const { t } = useLingui();
	return (
		<section
			aria-label={t({ message: "Details" })}
			className="max-h-60 select-text overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/50 px-3 py-2 font-mono text-muted-foreground text-xs leading-5 wrap-anywhere"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll region must be reachable by keyboard
			tabIndex={0}
		>
			{text}
		</section>
	);
}
