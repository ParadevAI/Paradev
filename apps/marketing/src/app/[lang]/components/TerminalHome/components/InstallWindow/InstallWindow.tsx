import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { INSTALL_BREW, INSTALL_CURL, SERVER_SETUP } from "../../commands";
import { CommandText } from "../CommandText";
import { CopyButton } from "../CopyButton";
import { DownloadActions } from "../DownloadActions";
import { Pane } from "../Pane";
import { Window } from "../Window";
import { WindowLink } from "../WindowLink";

export function InstallWindow() {
	const { t } = useLingui();

	return (
		<Window
			id="install"
			heading={<Trans>Install it, then run the loop.</Trans>}
			lead={
				<Trans>
					The desktop app includes the CLI. On a server, install the CLI alone.
				</Trans>
			}
			meta={
				<WindowLink href={`${COMPANY.DOCS_URL}/cli/getting-started`}>
					<Trans>Docs</Trans>
				</WindowLink>
			}
		>
			<div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.24fr)]">
				<Pane
					title={<Trans>desktop app</Trans>}
					className="px-4 pt-8 pb-9 sm:px-6 lg:pt-10"
				>
					<DownloadActions source="footer" />
				</Pane>
				<Pane title={<Trans>server</Trans>} className="pt-5 pb-6 lg:border-l">
					<ul className="text-[0.8125rem] leading-5">
						{SERVER_SETUP.map(({ id, label, command }) => {
							const commandElementId = `install-${id}`;
							const installs =
								command === INSTALL_BREW || command === INSTALL_CURL;
							return (
								<li
									key={id}
									className="tty-row grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-4 py-1.5 sm:grid-cols-[17ch_minmax(0,1fr)_auto] sm:px-6"
								>
									<span className="text-(color:--tty-dim) max-sm:col-span-2">
										{t(label)}
									</span>
									<code
										id={commandElementId}
										className="whitespace-pre-wrap font-[inherit] [overflow-wrap:anywhere]"
									>
										<CommandText command={command} />
									</code>
									<CopyButton
										command={command}
										commandElementId={commandElementId}
										event={
											installs
												? "download_command_copied"
												: "home_command_copied"
										}
										className="-mr-2"
									/>
								</li>
							);
						})}
					</ul>
				</Pane>
			</div>
		</Window>
	);
}
