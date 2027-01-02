import { Trans } from "@lingui/react/macro";
import { GoGitPullRequest } from "react-icons/go";
import { MockButton } from "@/app/[lang]/components/MockButton";
import { PassedRow } from "./components/PassedRow";

const CHECKS = ["Build", "Lint", "Test", "Typecheck"];

export function PullRequestCard() {
	return (
		<div
			aria-hidden="true"
			className="rounded-xl border border-border bg-[#0b0b0b] text-foreground text-sm"
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-border border-b px-5 py-4 sm:px-7">
				<span className="flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 font-medium text-success text-xs">
					<GoGitPullRequest className="size-3.5" />
					<Trans context="pull request or issue state">Open</Trans>
				</span>
				<span>
					Settings → modal <span className="text-muted-foreground">#2841</span>
				</span>
				<span className="ml-auto flex gap-2 font-mono text-xs max-sm:hidden">
					<span className="text-success">+128</span>
					<span className="text-destructive">−41</span>
				</span>
			</div>
			<dl className="grid gap-x-8 gap-y-3 px-5 py-6 sm:grid-cols-[8rem_1fr] sm:gap-y-5 sm:px-7">
				<dt className="text-muted-foreground">
					<Trans>Merge status</Trans>
				</dt>
				<dd>
					<PassedRow>
						<Trans>Can merge without conflicts</Trans>
					</PassedRow>
				</dd>
				<dt className="text-muted-foreground">
					<Trans>Checks</Trans>
				</dt>
				<dd className="grid grid-cols-2 gap-2">
					{CHECKS.map((check) => (
						<PassedRow key={check}>{check}</PassedRow>
					))}
				</dd>
				<dt className="text-muted-foreground">
					<Trans>Reviews</Trans>
				</dt>
				<dd>
					<PassedRow>
						<Trans>Approved</Trans>
					</PassedRow>
				</dd>
			</dl>
			<div className="flex justify-end border-border border-t px-5 py-4 sm:px-7">
				<MockButton primary>
					<Trans>Squash and merge</Trans>
				</MockButton>
			</div>
		</div>
	);
}
