import { useLingui } from "@lingui/react/macro";
import type { Support } from "../../agents";
import { FEATURES } from "../../features";
import { SupportMark } from "../SupportMark";

const SUPPORT: Support[] = ["yes", "partial", "no"];

export function Legend() {
	const { t } = useLingui();

	return (
		<div className="grid gap-x-10 gap-y-3 border-(color:--tty-line) border-t px-4 py-4 text-[0.8125rem] leading-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto]">
			<dl className="grid gap-x-10 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
				{FEATURES.map(({ id, name, meaning }) => (
					<div key={id} className="flex gap-[1ch] lg:block">
						<dt className="w-[7ch] shrink-0 text-foreground lg:w-auto">
							{t(name)}
						</dt>
						<dd className="text-pretty text-muted-foreground">{t(meaning)}</dd>
					</div>
				))}
			</dl>
			<ul className="flex gap-x-[3ch] text-muted-foreground lg:block">
				{SUPPORT.map((support) => (
					<li key={support}>
						<SupportMark support={support} withName />
					</li>
				))}
			</ul>
		</div>
	);
}
