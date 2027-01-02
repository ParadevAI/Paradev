import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { RefObject } from "react";

const PAGE_KEYS: { keys: string; action: MessageDescriptor }[] = [
	{ keys: "0-8", action: msg({ message: "Go to a section" }) },
	{ keys: "Enter", action: msg({ message: "Answer the blocked agent" }) },
	{ keys: "j k", action: msg({ message: "Next or previous command" }) },
	{ keys: "y", action: msg({ message: "Copy the command" }) },
	{ keys: "/", action: msg({ message: "Filter the commands" }) },
	{ keys: "d", action: msg({ message: "Download Paradev" }) },
	{ keys: "?", action: msg({ message: "Show these keys" }) },
];

interface KeyHelpProps {
	ref: RefObject<HTMLDialogElement | null>;
	enabled: boolean;
	onEnabledChange: (enabled: boolean) => void;
}

export function KeyHelp({ ref, enabled, onEnabledChange }: KeyHelpProps) {
	const { t } = useLingui();

	return (
		<dialog
			ref={ref}
			aria-labelledby="key-help-heading"
			onClick={(event) => {
				if (event.target === event.currentTarget) event.currentTarget.close();
			}}
			onKeyDown={(event) => {
				if (event.key !== "?") return;
				event.preventDefault();
				event.currentTarget.close();
			}}
			className="m-auto w-[min(26rem,calc(100vw-2rem))] border border-brand bg-background p-0 text-foreground backdrop:bg-black/70"
		>
			<div className="p-6 text-sm">
				<h2 id="key-help-heading" className="text-brand-light">
					<Trans>Keys on this page</Trans>
				</h2>
				<dl className="mt-5 grid grid-cols-[6ch_minmax(0,1fr)] gap-x-4 gap-y-3">
					{PAGE_KEYS.map(({ keys, action }) => (
						<div key={keys} className="contents">
							<dt className="text-brand-light">
								<kbd className="font-[inherit]">{keys}</kbd>
							</dt>
							<dd className="text-muted-foreground">{t(action)}</dd>
						</div>
					))}
				</dl>
				<div className="mt-7 flex items-center justify-between gap-4 border-(color:--tty-line) border-t pt-5">
					<label className="flex cursor-pointer items-center gap-3">
						<input
							type="checkbox"
							checked={enabled}
							onChange={(event) => onEnabledChange(event.target.checked)}
							className="size-4 accent-brand"
						/>
						<Trans>Use these keys</Trans>
					</label>
					<button
						type="button"
						onClick={(event) => event.currentTarget.closest("dialog")?.close()}
						className="bg-foreground px-4 py-2 text-background outline-none transition-colors hover:bg-brand hover:text-black focus-visible:bg-brand focus-visible:text-black"
					>
						<Trans>Close</Trans>
					</button>
				</div>
			</div>
		</dialog>
	);
}
