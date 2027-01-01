import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { SetupNotice } from "../SetupNotice";

export function InstallGithubApp({
	canInstall,
	inPlan,
	isBusy,
	isChecking,
	onInstall,
	onCheckAgain,
}: {
	/** GitHub connections are an owner's or admin's to make. */
	canInstall: boolean;
	inPlan: boolean;
	isBusy: boolean;
	isChecking: boolean;
	onInstall: () => void;
	onCheckAgain: () => void;
}) {
	const { t } = useLingui();
	if (!inPlan) {
		return (
			<SetupNotice
				title={t({ message: "Not included in your plan" })}
				message={t({
					message: "Cloud environments are not included in your plan.",
				})}
			/>
		);
	}
	return (
		<SetupNotice
			title={t({ message: "Connect GitHub" })}
			message={t({
				message:
					"Cloud environments check out your repositories from GitHub. Install the Paradev GitHub App first; you only do this once.",
			})}
			detail={
				canInstall
					? undefined
					: t({
							message:
								"Only organization owners and admins can connect GitHub accounts. Ask one of them to connect it.",
						})
			}
		>
			{canInstall ? (
				<Button
					className="h-auto min-h-10 sm:h-auto"
					disabled={isBusy}
					onPress={onInstall}
				>
					<Text className="text-center">
						<Trans>Install GitHub App</Trans>
					</Text>
				</Button>
			) : null}
			<Button
				disabled={isChecking}
				className="h-auto min-h-9 py-1 sm:h-auto"
				size="sm"
				variant="ghost"
				onPress={onCheckAgain}
			>
				<Text>
					<Trans>Check again</Trans>
				</Text>
			</Button>
		</SetupNotice>
	);
}
