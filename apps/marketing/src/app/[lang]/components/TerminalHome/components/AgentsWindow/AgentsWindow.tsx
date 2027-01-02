import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { AgentLogo } from "../../../AgentLogo";
import { Window } from "../Window";
import { WindowLink } from "../WindowLink";
import { SUPPORTED_AGENTS } from "./agents";
import { Legend } from "./components/Legend";
import { SupportMark } from "./components/SupportMark";
import { FEATURES } from "./features";

const PER_COLUMN = 7;
const COLUMNS = [0, 1, 2].map((column) =>
	SUPPORTED_AGENTS.slice(column * PER_COLUMN, (column + 1) * PER_COLUMN),
);

export function AgentsWindow() {
	const { t } = useLingui();

	return (
		<Window
			id="agents"
			heading={<Trans>Any agent that runs in a terminal.</Trans>}
			lead={
				<Trans>
					Use the plans and API keys you already have. An agent that is not in
					this list still gets its own worktree, branch and terminal.
				</Trans>
			}
			meta={
				<WindowLink href={`${COMPANY.DOCS_URL}/supported-agents`}>
					<Trans>Docs</Trans>
				</WindowLink>
			}
		>
			<Legend />
			<div className="grid border-(color:--tty-line) border-t text-[0.8125rem] lg:grid-cols-3">
				{COLUMNS.map((agents, column) => (
					<div
						key={agents[0]?.name}
						className="border-(color:--tty-line) px-4 last:max-lg:pb-5 sm:px-6 lg:border-l lg:pt-2 lg:pb-6 lg:first:border-l-0"
					>
						<table className="w-full table-fixed">
							<colgroup>
								<col />
								<col
									className="w-10.25 min-[22.5rem]:w-12 lg:w-10.25 xl:w-12"
									span={4}
								/>
							</colgroup>
							<thead
								className={`text-(color:--tty-dim) text-[0.625rem] tracking-[-0.04em] min-[22.5rem]:text-[0.6875rem] lg:text-[0.625rem] xl:text-[0.6875rem] ${column > 0 ? "max-lg:sr-only" : ""}`}
							>
								<tr>
									<th scope="col" className="py-2 text-left font-normal">
										<span className="sr-only">
											<Trans>Agent</Trans>
										</span>
									</th>
									{FEATURES.map(({ id, name }) => (
										<th
											key={id}
											scope="col"
											className="py-2 text-center font-normal"
										>
											{t(name)}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{agents.map((agent) => (
									<tr
										key={agent.name}
										className="h-[1.875rem] hover:bg-foreground/[0.05] lg:h-[2.125rem]"
									>
										<th scope="row" className="text-left font-normal">
											<span className="flex items-center gap-3">
												{agent.logo ? (
													<AgentLogo agent={agent.logo} />
												) : (
													<span
														aria-hidden="true"
														className="w-4 text-center text-(color:--tty-dim)"
													>
														$
													</span>
												)}
												<span className="truncate">{agent.name}</span>
											</span>
										</th>
										{FEATURES.map(({ id }) => (
											<td key={id} className="text-center">
												<SupportMark support={agent[id]} />
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				))}
			</div>
		</Window>
	);
}
