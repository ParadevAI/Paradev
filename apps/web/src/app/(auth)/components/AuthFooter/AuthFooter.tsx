"use client";

import { Trans } from "@lingui/react/macro";
import { env } from "@/env";

export function AuthFooter() {
	"use no memo";

	return (
		<footer className="text-muted-foreground mx-auto max-w-[350px] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-xs leading-5 text-balance">
			<Trans>
				By continuing, you agree to our{" "}
				<a
					href={`${env.NEXT_PUBLIC_MARKETING_URL}/terms`}
					target="_blank"
					rel="noopener noreferrer"
					className="hover:text-primary underline underline-offset-4"
				>
					Terms of Service
				</a>{" "}
				and{" "}
				<a
					href={`${env.NEXT_PUBLIC_MARKETING_URL}/privacy`}
					target="_blank"
					rel="noopener noreferrer"
					className="hover:text-primary underline underline-offset-4"
				>
					Privacy Policy
				</a>
				.
			</Trans>
		</footer>
	);
}
