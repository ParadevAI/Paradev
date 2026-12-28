import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import type { ToolInstallFailure } from "../useToolInstallState";

export function useToolInstallFailure(
	name: string,
	vendor: string,
	onCheckAgain: () => Promise<boolean>,
) {
	const { t } = useLingui();
	const [checking, setChecking] = useState(false);
	const [stillMissing, setStillMissing] = useState(false);

	const message = (reason: ToolInstallFailure) => {
		const messages: Record<ToolInstallFailure, string> = {
			unsupported: t`Paradev can install ${name} on a Mac only. Install it yourself, then click Check again.`,
			offline: t`Couldn't reach ${vendor}. Check your internet connection and try again.`,
			"rate-limited": t`${vendor} is limiting downloads right now. Wait a minute and try again.`,
			download: t`The download didn't finish. Try again.`,
			checksum: t`The download looked wrong, so Paradev didn't install it. Try again.`,
			signature: t`The download isn't signed by ${vendor}, so Paradev didn't install it.`,
			"disk-full": t`There isn't enough free disk space to install ${name}. Free up some space and try again.`,
			install: t`Couldn't set up ${name} on this computer.`,
			stalled: t`The install stopped responding.`,
		};
		return messages[reason];
	};
	const checkAgain = async () => {
		setChecking(true);
		const installed = await onCheckAgain().catch(() => false);
		setChecking(false);
		setStillMissing(!installed);
	};
	return { message, checking, stillMissing, checkAgain };
}
