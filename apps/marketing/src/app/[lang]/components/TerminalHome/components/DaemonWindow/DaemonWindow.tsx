import { Trans } from "@lingui/react/macro";
import { START_HOST } from "../../commands";
import { CommandText } from "../CommandText";
import { CopyButton } from "../CopyButton";
import { Window } from "../Window";
import { LifecycleTable } from "./components/LifecycleTable";
import { ProcessTree } from "./components/ProcessTree";

export function DaemonWindow() {
	return (
		<Window
			id="daemon"
			legacyId="how-it-works"
			heading={<Trans>Quit the app. Your agents keep running.</Trans>}
			lead={
				<Trans>
					Terminal agents run in a background daemon, not in the app window.
					When you open Paradev again, each terminal comes back with its
					scrollback.
				</Trans>
			}
		>
			<div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
				<LifecycleTable />
				<div className="flex flex-col border-(color:--tty-line) lg:border-l">
					<ProcessTree />
					<div className="tty-row border-(color:--tty-line) border-t px-4 py-5 text-[0.8125rem] leading-5 sm:px-6">
						<p className="text-pretty text-muted-foreground">
							<Trans>
								To reach this machine without the app, quit the app first, then
								start the host from the standalone CLI.
							</Trans>
						</p>
						<div className="mt-3 flex items-baseline justify-between gap-3">
							<code id="daemon-start" className="font-[inherit]">
								<CommandText command={START_HOST} />
							</code>
							<CopyButton
								command={START_HOST}
								commandElementId="daemon-start"
								className="-mr-2"
							/>
						</div>
					</div>
				</div>
			</div>
		</Window>
	);
}
