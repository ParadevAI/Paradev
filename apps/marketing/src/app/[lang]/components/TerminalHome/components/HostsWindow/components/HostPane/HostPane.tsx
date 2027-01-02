import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { CommandText } from "../../../CommandText";
import { CopyButton } from "../../../CopyButton";
import { Pane } from "../../../Pane";

interface HostPaneProps {
	flag: string;
	name: ReactNode;
	commands: string[];
	note?: ReactNode;
	className?: string;
	children: ReactNode;
}

export function HostPane({
	flag,
	name,
	commands,
	note,
	className,
	children,
}: HostPaneProps) {
	return (
		<Pane
			title={flag}
			className={cn(
				"flex flex-col px-4 pt-7 pb-6 sm:px-6 lg:pt-9 lg:pb-8",
				className,
			)}
		>
			<h3 className="font-medium text-base text-foreground">{name}</h3>
			<p className="mt-1.5 max-w-[60ch] text-pretty text-muted-foreground text-sm leading-6">
				{children}
			</p>
			<ul className="mt-auto pt-4 text-[0.8125rem] leading-5">
				{commands.map((command, index) => {
					const commandElementId = `host${flag.replaceAll(/\W+/g, "-")}-${index}`;
					const [before = "", after] = command.split(flag);
					return (
						<li
							key={command}
							className="tty-row -mx-2 flex items-baseline gap-3 px-2 py-1"
						>
							<code
								id={commandElementId}
								className="min-w-0 flex-1 whitespace-pre-wrap font-[inherit] [overflow-wrap:anywhere]"
							>
								<CommandText command={before} />
								{after !== undefined && (
									<>
										<span className="bg-brand text-black">{flag}</span>
										<CommandText command={after} />
									</>
								)}
							</code>
							<CopyButton
								command={command}
								commandElementId={commandElementId}
								className="-mr-2"
							/>
						</li>
					);
				})}
			</ul>
			{note && (
				<p className="mt-1 text-pretty text-(color:--tty-dim) text-[0.8125rem] leading-5">
					{note}
				</p>
			)}
		</Pane>
	);
}
