import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

type Answer = "yes" | "no" | "paused";

interface DaemonRow {
	id: string;
	action: MessageDescriptor;
	running: Answer;
	runningNote?: MessageDescriptor;
	reachable: Answer;
	reachableNote?: MessageDescriptor;
}

const ROWS: DaemonRow[] = [
	{
		id: "close-window",
		action: msg({ message: "Close the last window (macOS)" }),
		running: "yes",
		reachable: "yes",
		reachableNote: msg({ message: "with Remote Access on" }),
	},
	{
		id: "quit",
		action: msg({ message: "Quit with ⌘Q" }),
		running: "yes",
		reachable: "no",
		reachableNote: msg({ message: "until you open it again" }),
	},
	{
		id: "update",
		action: msg({ message: "Install an update" }),
		running: "yes",
		reachable: "yes",
		reachableNote: msg({ message: "after the app restarts" }),
	},
	{
		id: "sleep",
		action: msg({ message: "Close the laptop" }),
		running: "paused",
		runningNote: msg({ message: "until it wakes" }),
		reachable: "no",
	},
	{
		id: "quit-completely",
		action: msg({ message: "Quit Paradev Completely" }),
		running: "no",
		reachable: "no",
	},
	{
		id: "restart",
		action: msg({ message: "Restart the computer" }),
		running: "no",
		runningNote: msg({ message: "but agents can often resume" }),
		reachable: "no",
	},
];

const ANSWER_CLASS: Record<Answer, string> = {
	yes: "text-(color:--tty-green)",
	no: "text-(color:--tty-red)",
	paused: "text-(color:--tty-yellow)",
};

const CELL =
	"py-2.5 pr-3 align-baseline font-normal first:pl-4 last:pr-4 sm:first:pl-6 sm:last:pr-6 lg:py-3";

export function LifecycleTable() {
	const { t } = useLingui();

	const answer = (value: Answer) => (
		<span className={ANSWER_CLASS[value]}>
			{value === "yes"
				? t({ message: "yes", context: "answer in a table" })
				: value === "no"
					? t({ message: "no", context: "answer in a table" })
					: t({ message: "paused", context: "answer in a table" })}
		</span>
	);

	return (
		<table className="w-full table-fixed border-(color:--tty-line) border-t text-left text-xs leading-5 min-[22.5rem]:text-[0.8125rem]">
			<colgroup>
				<col className="w-[36%] lg:w-[34%]" />
				<col className="w-[30%] lg:w-[32%]" />
				<col />
			</colgroup>
			<thead className="text-(color:--tty-dim)">
				<tr className="border-(color:--tty-line) border-b">
					<th scope="col" className={CELL}>
						<Trans>You do this</Trans>
					</th>
					<th scope="col" className={CELL}>
						<Trans>Agents keep running</Trans>
					</th>
					<th scope="col" className={CELL}>
						<Trans>Your phone can reach them</Trans>
					</th>
				</tr>
			</thead>
			<tbody>
				{ROWS.map((row) => (
					<tr
						key={row.id}
						className="border-(color:--tty-line) border-b last:border-b-0 hover:bg-foreground/[0.05]"
					>
						<th scope="row" className={CELL}>
							{t(row.action)}
						</th>
						<td className={CELL}>
							{answer(row.running)}{" "}
							<span className="text-muted-foreground">
								{row.runningNote && t(row.runningNote)}
							</span>
						</td>
						<td className={CELL}>
							{answer(row.reachable)}{" "}
							<span className="text-muted-foreground">
								{row.reachableNote && t(row.reachableNote)}
							</span>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
