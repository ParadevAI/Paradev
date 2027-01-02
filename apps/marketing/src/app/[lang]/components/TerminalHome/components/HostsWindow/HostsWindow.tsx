import { Trans } from "@lingui/react/macro";
import { HOST_COMMANDS } from "../../commands";
import { Window } from "../Window";
import { WindowLink } from "../WindowLink";
import { HostPane } from "./components/HostPane";
import { PhonePane } from "./components/PhonePane";

export function HostsWindow() {
	return (
		<Window
			id="hosts"
			heading={<Trans>One flag picks the machine.</Trans>}
			lead={
				<Trans>
					The same command creates a workspace on your laptop, on your own
					server or in the cloud.
				</Trans>
			}
			meta={
				<WindowLink href="/pricing">
					<Trans>Pricing</Trans>
				</WindowLink>
			}
		>
			<div className="grid lg:grid-cols-2">
				<HostPane
					flag="--local"
					name={<Trans>This computer</Trans>}
					commands={[HOST_COMMANDS.local]}
				>
					<Trans>
						You get an ordinary git worktree on your own disk. Open it with any
						tool you like.
					</Trans>
				</HostPane>
				<HostPane
					flag="--host $host"
					name={<Trans>Your own server</Trans>}
					commands={[HOST_COMMANDS.add, HOST_COMMANDS.remote]}
					note={
						<Trans>
							Get $host from paradev hosts list and $project from paradev
							projects list{" "}
							<span className="whitespace-nowrap">--host $host</span>.
						</Trans>
					}
					className="lg:border-l"
				>
					<Trans>
						Add a Mac or Linux machine over SSH. Its agents keep working while
						your laptop sleeps. Needs a paid plan.
					</Trans>
				</HostPane>
				<HostPane
					flag="--host cloud"
					name={<Trans>A cloud sandbox</Trans>}
					commands={[HOST_COMMANDS.cloud]}
				>
					<Trans>
						Each workspace gets its own sandbox with your repositories in it.
						Needs a paid plan.
					</Trans>
				</HostPane>
				<PhonePane className="lg:border-l" />
			</div>
		</Window>
	);
}
