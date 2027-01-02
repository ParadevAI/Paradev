import { INSTALL_BREW, INSTALL_CURL } from "../../../../commands";
import { CommandText } from "../../../CommandText";
import { CopyButton } from "../../../CopyButton";

const COMMANDS = [
	{ commandElementId: "hero-brew", command: INSTALL_BREW },
	{ commandElementId: "hero-curl", command: INSTALL_CURL },
];

export function InstallCommands() {
	return (
		<ul className="border-(color:--tty-line) border-t pb-3 max-sm:hidden">
			{COMMANDS.map(({ commandElementId, command }) => (
				<li
					key={commandElementId}
					className="tty-row flex h-10 items-center gap-3 border-(color:--tty-line) border-b pr-2 pl-4 text-[0.8125rem] last:border-b-0 sm:pr-4 sm:pl-6"
				>
					<span aria-hidden="true" className="select-none text-brand-light">
						$
					</span>
					<code
						id={commandElementId}
						className="min-w-0 flex-1 truncate font-[inherit]"
					>
						<CommandText command={command} />
					</code>
					<CopyButton
						command={command}
						commandElementId={commandElementId}
						event="download_command_copied"
					/>
				</li>
			))}
		</ul>
	);
}
