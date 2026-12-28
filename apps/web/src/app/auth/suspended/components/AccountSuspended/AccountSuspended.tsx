"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import { Mail, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { SignInForm } from "@/app/(auth)/sign-in/[[...sign-in]]/components/SignInForm";

export function AccountSuspended({ callbackURL }: { callbackURL: string }) {
	const [switching, setSwitching] = useState(false);
	const mobile = callbackURL.startsWith("superset://");

	return (
		<main className="flex min-h-dvh items-center justify-center bg-background p-6">
			{switching ? (
				<SignInForm
					redirect={callbackURL}
					callbackErrorParam={null}
					connectorName={null}
					sessionExpired={false}
				/>
			) : (
				<div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
					<div className="rounded-full bg-muted p-4">
						<ShieldAlert className="size-7 text-muted-foreground" aria-hidden />
					</div>
					<div className="space-y-2">
						<h1 className="text-balance font-semibold text-2xl tracking-tight">
							<Trans>Your account has been suspended</Trans>
						</h1>
						<p className="text-pretty text-muted-foreground text-sm leading-relaxed">
							<Trans>
								You can’t sign in to Paradev with this account. If you think
								this is a mistake, contact support.
							</Trans>
						</p>
					</div>
					<div className="grid w-full gap-3">
						<Button asChild className="min-h-11">
							<a href={COMPANY.MAIL_TO}>
								<Mail aria-hidden />
								<Trans>Contact support</Trans>
							</a>
						</Button>
						<Button
							variant="outline"
							className="h-auto min-h-11 whitespace-normal"
							asChild={mobile}
							onClick={mobile ? undefined : () => setSwitching(true)}
						>
							{mobile ? (
								<a href="superset://">
									<Trans>Sign in with another account</Trans>
								</a>
							) : (
								<Trans>Sign in with another account</Trans>
							)}
						</Button>
					</div>
				</div>
			)}
		</main>
	);
}
