"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { UNIX_COMMANDS } from "../../../../commands";
import { COMMAND_FILTER_ID } from "../../../../constants";
import { CommandText } from "../../../CommandText";
import { CopyButton } from "../../../CopyButton";

const PHONE_ROWS = 6;

export function CommandTable() {
	const { t } = useLingui();
	const [filter, setFilter] = useState("");
	const [expanded, setExpanded] = useState(false);
	const listRef = useRef<HTMLUListElement>(null);

	const needle = filter.trim().toLowerCase();
	const rows = UNIX_COMMANDS.map((entry) => ({
		...entry,
		description: t(entry.description),
	})).filter(({ unix, command, description }) =>
		`${unix} ${command} ${description}`.toLowerCase().includes(needle),
	);
	const total = UNIX_COMMANDS.length;
	const collapsed = !expanded && needle === "";

	const showAll = () => {
		flushSync(() => setExpanded(true));
		listRef.current?.children[PHONE_ROWS]
			?.querySelector("button")
			?.focus({ preventScroll: true });
	};

	return (
		<div className="text-[0.8125rem]">
			<div className="flex h-11 items-center gap-3 border-(color:--tty-line) border-t bg-foreground/[0.03] px-4 focus-within:outline-2 focus-within:outline-brand focus-within:-outline-offset-2 sm:px-6">
				<label htmlFor={COMMAND_FILTER_ID} className="text-brand-light">
					<span aria-hidden="true">/</span>
					<span className="sr-only">
						<Trans>Filter the commands</Trans>
					</span>
				</label>
				<input
					id={COMMAND_FILTER_ID}
					type="text"
					value={filter}
					autoComplete="off"
					autoCapitalize="off"
					spellCheck={false}
					placeholder={t({
						message: "filter",
						context: "placeholder of a search box for commands",
					})}
					onChange={(event) => setFilter(event.target.value)}
					onKeyDown={(event) => {
						if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
						setFilter("");
						event.currentTarget.blur();
					}}
					className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground caret-brand outline-none placeholder:text-(color:--tty-dim) sm:text-[0.8125rem]"
				/>
				<output className="text-(color:--tty-dim) tabular-nums">
					{rows.length}/{total}
				</output>
			</div>
			<ul ref={listRef} className="border-(color:--tty-line) border-t">
				{rows.map(({ id, unix, command, description }, index) => {
					const commandElementId = `command-${id}`;
					return (
						<li
							key={id}
							className={cn(
								"tty-row grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 border-(color:--tty-line) border-b px-4 py-2.5 transition-colors hover:bg-foreground/[0.05] sm:px-6 lg:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,25.5rem)_3.5rem] lg:gap-x-6 lg:py-2",
								collapsed && index >= PHONE_ROWS && "max-sm:hidden",
							)}
						>
							<span className="text-brand-light">{unix}</span>
							<code
								id={commandElementId}
								className="order-last col-span-2 whitespace-pre-wrap font-[inherit] leading-5 [overflow-wrap:anywhere] lg:order-none lg:col-span-1"
							>
								<CommandText command={command} />
							</code>
							<p className="order-last col-span-2 text-muted-foreground leading-5 lg:order-none lg:col-span-1">
								{description}
							</p>
							<CopyButton
								command={command}
								commandElementId={commandElementId}
								className="-mr-2 justify-self-end"
							/>
						</li>
					);
				})}
				{rows.length === 0 && (
					<li className="border-(color:--tty-line) border-b px-4 py-6 text-muted-foreground sm:px-6">
						<Trans>No command matches.</Trans>{" "}
						<button
							type="button"
							onClick={() => {
								setFilter("");
								document.getElementById(COMMAND_FILTER_ID)?.focus();
							}}
							className="text-foreground underline underline-offset-4"
						>
							<Trans>Clear the filter</Trans>
						</button>
					</li>
				)}
			</ul>
			{collapsed && (
				<button
					type="button"
					onClick={showAll}
					className="h-11 w-full border-(color:--tty-line) border-b px-4 text-left text-foreground outline-none focus-visible:bg-foreground focus-visible:text-background sm:hidden"
				>
					<Trans>Show all {total} commands</Trans>
				</button>
			)}
			<p className="px-4 pt-4 pb-8 text-pretty text-(color:--tty-dim) leading-5 sm:px-6">
				<Trans>
					$ws and $term stand for the IDs that paradev snapshot prints. Outside
					a Paradev terminal of the same project, ws create also needs{" "}
					<span className="whitespace-nowrap">--project</span>.
				</Trans>
			</p>
		</div>
	);
}
