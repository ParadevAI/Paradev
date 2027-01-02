import { Trans } from "@lingui/react/macro";
import { RACE_LOOP } from "../../../../commands";
import { CommandText } from "../../../CommandText";
import { CopyButton } from "../../../CopyButton";
import { Pane } from "../../../Pane";
import { PrintLine } from "../../../PrintLine";

const AGENTS = ["claude", "codex", "opencode"];
const LOOP_LINES = RACE_LOOP.split("\n");

export function ShellPane() {
	return (
		<Pane
			active
			title="~/acme-web"
			meta={
				<CopyButton
					command={RACE_LOOP}
					commandElementId="race-loop"
					className="-mx-2"
				/>
			}
		>
			<pre className="whitespace-pre-wrap px-4 pt-5 pb-4 font-[inherit] text-[0.8125rem] leading-5 sm:px-6">
				<PrintLine line={0} className="text-(color:--tty-dim)">
					#{" "}
					<Trans>
						Three agents try the same fix. Change the task and run it in a
						Paradev terminal.
					</Trans>
				</PrintLine>
				<code id="race-loop" className="font-[inherit]">
					{LOOP_LINES.map((text, index) => (
						<PrintLine
							key={text}
							line={index + 1}
							className="-indent-[6ch] pl-[6ch]"
						>
							<span className="select-none text-(color:--tty-dim)">
								{index === 0 ? "$ " : "  "}
							</span>
							<CommandText command={text} />
						</PrintLine>
					))}
				</code>
				{AGENTS.map((agent, index) => (
					<PrintLine
						key={agent}
						line={LOOP_LINES.length + 4 + index * 4}
						className="truncate text-muted-foreground"
					>
						Created workspace "race-{agent}" on host 7f3a9c
					</PrintLine>
				))}
				<PrintLine line={LOOP_LINES.length + 16}>
					<span className="text-(color:--tty-dim)">$ </span>
					<span
						aria-hidden="true"
						className="tty-caret inline-block h-[1.2em] w-[1ch] translate-y-[0.25em] bg-brand"
					/>
				</PrintLine>
			</pre>
		</Pane>
	);
}
