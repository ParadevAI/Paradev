import { Trans, useLingui } from "@lingui/react/macro";

export function JevHelp({ agents }: { agents: string[] }) {
	const { t } = useLingui();
	const agent = (agents[0] ?? "Claude").toLowerCase();
	const rows = [
		{
			label: t`Open`,
			examples: [
				t`open changes`,
				t`show the files`,
				t`new terminal`,
				t`open localhost:3000`,
			],
		},
		{
			label: t`Agents`,
			examples: [
				t`open ${agent}`,
				t`start ${agent} called reviewer`,
				t`close all agents`,
			],
		},
		{
			label: t`Your agents`,
			examples: agents.map((label) => label.toLowerCase()),
		},
		{
			label: t`Name the tab`,
			examples: [t`new terminal named api server`],
		},
		{
			label: t`Rename`,
			examples: [
				t`rename this tab to Orca`,
				t`rename latest claude chat to Orca`,
			],
		},
		{
			label: t`Close`,
			examples: [
				t`close this`,
				t`close files`,
				t`close latest claude chat`,
				t`close all claude chats`,
				t`close all workers`,
			],
		},
		{
			label: t`Merge`,
			examples: [
				t`merge claude 1 and claude 2`,
				t`merge the 2 latest tabs`,
				t`merge all claude chats`,
				t`merge all tabs`,
			],
		},
		{
			label: t`Unmerge`,
			examples: [t`unmerge`, t`pop out the terminal`],
		},
		{
			label: t`Layout`,
			examples: [
				t`2 on top, 1 at the bottom`,
				t`3 columns`,
				t`2x2 grid`,
				t`stack them`,
				t`terminal at the bottom`,
			],
		},
		{ label: t`Go to a tab`, examples: [t`go to the server tab`] },
		{ label: t`Split`, examples: [t`split right`, t`split down`] },
		{
			label: t`Sidebar`,
			examples: [t`hide the sidebar`, t`show the sidebar`],
		},
		{ label: t`Zen mode`, examples: [t`zen mode`, t`exit zen`] },
		{
			label: t`One word`,
			examples: [
				"terminal",
				"changes",
				"files",
				"browser",
				"split",
				"sidebar",
				"zen",
				"one more",
				"close",
			],
		},
	];

	return (
		<div className="mb-2 max-h-[45vh] overflow-auto rounded-xl border border-border bg-popover px-4 py-3 text-popover-foreground shadow-xl">
			<h3 className="text-sm font-semibold">
				<Trans>What Jev can do here</Trans>
			</h3>
			<p className="pb-2 text-xs text-muted-foreground">
				<Trans>Say it in your own words. These are examples.</Trans>
			</p>
			<dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
				{rows
					.filter((row) => row.examples.length > 0)
					.map((row) => (
						<div key={row.label} className="contents">
							<dt className="whitespace-nowrap text-muted-foreground">
								{row.label}
							</dt>
							<dd className="flex flex-wrap gap-1">
								{row.examples.map((example) => (
									<span
										key={example}
										className="rounded-md border border-border bg-muted/50 px-1.5 py-0.5 text-xs"
									>
										{example}
									</span>
								))}
							</dd>
						</div>
					))}
			</dl>
		</div>
	);
}
