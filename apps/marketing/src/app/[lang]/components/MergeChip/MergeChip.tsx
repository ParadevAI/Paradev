import { Trans } from "@lingui/react/macro";

export function MergeChip({ tone = "ember" }: { tone?: "ember" | "ink" }) {
	return (
		<span
			className={`inline-flex h-8 shrink-0 items-center border border-ink px-3 text-[0.8125rem] font-medium ${tone === "ember" ? "bg-ember text-ink" : "bg-ink text-white"}`}
		>
			<Trans>Merge</Trans>
		</span>
	);
}
