import { Trans } from "@lingui/react/macro";
import { CreditCard, KeyRound } from "lucide-react";
import { useId } from "react";
import type { AccountCredentialKind } from "../../../../utils/apiBilling";

export function SignInMethod({
	value,
	onChange,
	disabledOptions = [],
}: {
	value: AccountCredentialKind;
	onChange: (value: AccountCredentialKind) => void;
	disabledOptions?: AccountCredentialKind[];
}) {
	const group = useId();
	return (
		<fieldset className="grid grid-cols-2 gap-2">
			<legend className="mb-2 text-sm font-medium">
				<Trans>Sign in with</Trans>
			</legend>
			{(["subscription", "api_key"] as const).map((option) => {
				const Icon = option === "subscription" ? CreditCard : KeyRound;
				return (
					<label
						key={option}
						className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 has-checked:border-primary has-checked:bg-muted/40 has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:ring-2"
					>
						<input
							type="radio"
							name={group}
							checked={value === option}
							disabled={disabledOptions.includes(option)}
							onChange={() => onChange(option)}
							className="mt-0.5 accent-primary dark:scheme-dark"
						/>
						<Icon className="mt-0.5 size-4 shrink-0" />
						<span className="flex-1 text-sm font-medium">
							{option === "subscription" ? (
								<Trans>Subscription</Trans>
							) : (
								<Trans>API key</Trans>
							)}
							<span className="mt-1 block text-xs font-normal text-muted-foreground">
								{option === "subscription" ? (
									<Trans>Uses your plan's limits.</Trans>
								) : (
									<Trans>Billed per token</Trans>
								)}
							</span>
						</span>
					</label>
				);
			})}
		</fieldset>
	);
}
