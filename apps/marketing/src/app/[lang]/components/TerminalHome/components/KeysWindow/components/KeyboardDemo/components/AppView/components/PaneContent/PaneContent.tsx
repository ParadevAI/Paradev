import { useLingui } from "@lingui/react/macro";
import { PERMISSION_LINES } from "../../../../../../../../sessions";
import { SessionLines } from "../../../../../../../SessionLines";
import type { DemoWorkspace, PaneKind } from "../../../../appState";

interface PaneContentProps {
	kind: PaneKind;
	focused: boolean;
	workspace: DemoWorkspace;
}

export function PaneContent({ kind, focused, workspace }: PaneContentProps) {
	const { t } = useLingui();
	const { branch, session } = workspace;

	const caret = focused && (
		<span className="tty-caret inline-block h-[1.2em] w-[1ch] translate-y-[0.2em] bg-brand" />
	);

	switch (kind) {
		case "agent":
			return (
				<div className="whitespace-pre p-3 text-foreground sm:px-4">
					{session && <SessionLines lines={session.lines} />}
					{session?.state === "blocked" && (
						<SessionLines lines={PERMISSION_LINES} />
					)}
				</div>
			);
		case "terminal":
			return (
				<p className="whitespace-pre p-3 text-foreground sm:px-4">
					<span className="text-(color:--tty-dim)">{branch} $ </span>
					{caret}
				</p>
			);
		case "chat":
			return (
				<div className="flex h-full flex-col justify-end p-3 sm:px-4">
					<p className="truncate border border-(color:--tty-line) px-3 py-2 text-(color:--tty-dim)">
						{caret}
						{t({ message: "Ask the agent, @mention files, run /commands" })}
					</p>
				</div>
			);
		case "browser":
			return (
				<p className="truncate border-(color:--tty-line) border-b px-3 py-1.5 sm:px-4">
					http://localhost:3000
				</p>
			);
		case "changes":
			return (
				<div className="whitespace-pre p-3 sm:px-4">
					{session ? (
						<>
							<p className="text-foreground">src/export/csv.ts</p>
							<SessionLines lines={session.diff} />
						</>
					) : (
						t({ message: "No changes" })
					)}
				</div>
			);
	}
}
