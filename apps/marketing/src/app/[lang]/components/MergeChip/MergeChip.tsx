import { Trans } from "@lingui/react/macro";

export function MergeChip({ ember = false }: { ember?: boolean }) {
	return (
		<span
			className={`inline-flex h-8 shrink-0 items-center rounded-lg px-3.5 text-sm text-white ${ember ? "bg-ember" : "bg-ink"}`}
		>
			<Trans>Merge</Trans>
		</span>
	);
}
