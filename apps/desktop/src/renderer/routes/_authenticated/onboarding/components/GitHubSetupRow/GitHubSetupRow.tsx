import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { Ref } from "react";
import { SiGithub } from "react-icons/si";
import { SetupRow } from "../SetupRow";

interface GitHubSetupRowProps {
	ref?: Ref<HTMLDivElement>;
	gh: { installed: boolean; authenticated: boolean } | undefined;
	/** An install is running, maybe started on another screen. */
	installing: boolean;
	onInstall: () => void;
	/** The install route is not known yet. */
	installPending: boolean;
	onSignIn: () => void;
}

export function GitHubSetupRow({
	ref,
	gh,
	installing,
	onInstall,
	installPending,
	onSignIn,
}: GitHubSetupRowProps) {
	const { t } = useLingui();
	const installed = gh?.installed === true;
	const ready = installed && gh?.authenticated === true;

	return (
		<SetupRow
			ref={ref}
			icon={<SiGithub />}
			title="GitHub CLI"
			detail={
				!gh
					? t`Checking…`
					: installing && !installed
						? t`Installing…`
						: ready
							? t`Signed in · clones private repos and opens pull requests`
							: installed
								? t`Not signed in · needed for private repos and pull requests`
								: t`Not installed · needed for private repos and pull requests`
			}
			done={ready}
			actions={
				gh &&
				(installed ? (
					<Button size="sm" onClick={onSignIn}>
						<Trans>Sign in</Trans>
					</Button>
				) : (
					<Button size="sm" onClick={onInstall} disabled={installPending}>
						<Trans>Install</Trans>
					</Button>
				))
			}
		/>
	);
}
