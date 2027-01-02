"use client";

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { useEffect, useRef } from "react";
import { useStatusMessage } from "../../stores/statusMessage";
import { WINDOW_IDS, WINDOW_NAMES, type WindowId } from "../../windows";
import { KeyHelp } from "./components/KeyHelp";
import { useActiveWindow } from "./hooks/useActiveWindow";
import { useKeysEnabled } from "./hooks/useKeysEnabled";
import { usePageKeys } from "./hooks/usePageKeys";

const KEY_HINTS: Partial<Record<WindowId, MessageDescriptor>> = {
	loop: msg({
		message: "enter answer, y copy",
		context: "terminal status bar key hints; keep the key names enter and y",
	}),
	commands: msg({
		message: "j/k move, y copy, / filter",
		context: "terminal status bar key hints; keep j, k, y and the slash",
	}),
};

const JUMP_HINT = msg({
	message: "0-8 jump",
	context: "terminal status bar key hint for the keys 0 to 8",
});

export function StatusLine() {
	const { t } = useLingui();
	const active = useActiveWindow();
	const message = useStatusMessage();
	const helpRef = useRef<HTMLDialogElement>(null);
	const listRef = useRef<HTMLUListElement>(null);
	const [keysEnabled, setKeysEnabled] = useKeysEnabled();
	const openHelp = () => helpRef.current?.showModal();

	usePageKeys({ enabled: keysEnabled, onHelp: openHelp });

	useEffect(() => {
		const list = listRef.current;
		const link = list?.querySelector<HTMLElement>(`[href="#${active}"]`);
		if (!list || !link) return;
		list.scrollTo({
			left: link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2,
		});
	}, [active]);

	return (
		<div className="sticky bottom-0 z-40 flex h-(--bottom-bar) items-stretch bg-brand text-[0.8125rem] text-black">
			<nav
				aria-label={t({ message: "Sections on this page" })}
				className="flex min-w-0 flex-1 items-stretch"
			>
				<span
					aria-hidden="true"
					className="hidden items-center pr-2 pl-6 sm:flex"
				>
					[paradev]
				</span>
				<ul
					ref={listRef}
					className="relative flex min-w-0 flex-1 items-stretch overflow-x-auto scrollbar-hide"
				>
					{WINDOW_IDS.map((id, index) => (
						<li key={id} className="flex">
							<a
								href={`#${id}`}
								aria-current={id === active ? "location" : undefined}
								className={cn(
									"flex items-center whitespace-nowrap px-3 outline-none transition-colors focus-visible:bg-black focus-visible:text-white sm:px-2",
									id === active
										? "bg-black text-brand-light"
										: "hover:bg-white/25",
								)}
							>
								{index}:{t(WINDOW_NAMES[id])}
							</a>
						</li>
					))}
				</ul>
			</nav>
			<button
				type="button"
				onClick={openHelp}
				className="hidden items-center gap-5 whitespace-nowrap pr-6 pl-4 outline-none transition-colors hover:bg-white/25 focus-visible:bg-black focus-visible:text-white sm:flex"
			>
				{keysEnabled && (
					<span aria-hidden="true" className="max-lg:hidden">
						{t(KEY_HINTS[active] ?? JUMP_HINT)}
					</span>
				)}
				<span>
					<Trans context="terminal status bar key hint; keep the question mark">
						? keys
					</Trans>
				</span>
			</button>
			<output className="contents">
				{message && (
					<span className="absolute inset-0 flex items-center gap-2 overflow-hidden whitespace-nowrap bg-(color:--tty-yellow) px-4 text-black sm:px-6">
						<Trans>Copied</Trans>:<span className="truncate">{message}</span>
					</span>
				)}
			</output>
			<KeyHelp
				ref={helpRef}
				enabled={keysEnabled}
				onEnabledChange={setKeysEnabled}
			/>
		</div>
	);
}
