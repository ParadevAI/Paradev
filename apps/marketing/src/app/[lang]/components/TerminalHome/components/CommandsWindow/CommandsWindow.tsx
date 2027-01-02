import { Trans } from "@lingui/react/macro";
import { Window } from "../Window";
import { CommandTable } from "./components/CommandTable";

export function CommandsWindow() {
	return (
		<Window
			id="commands"
			legacyId="features"
			heading={<Trans>ps, tail and xargs for agents.</Trans>}
			lead={
				<Trans>
					Each row pairs a tool you use today with the closest Paradev command.
					Most take <span className="whitespace-nowrap">--json</span>, so you
					can pipe the output.
				</Trans>
			}
		>
			<CommandTable />
		</Window>
	);
}
