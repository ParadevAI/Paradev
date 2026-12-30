import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Cloud, HardDrive } from "lucide-react";
import { useId } from "react";

export type StorageChoice = "local" | "managed";
export function TokenStorage({
	value,
	onChange,
	disabledOptions = [],
}: {
	value: StorageChoice;
	onChange: (value: StorageChoice) => void;
	disabledOptions?: StorageChoice[];
}) {
	const group = useId();
	return (
		<fieldset className="grid grid-cols-2 gap-2">
			<legend className="mb-2 text-sm font-medium">
				<Trans>Token storage</Trans>
			</legend>
			{(["local", "managed"] as const).map((option) => {
				const Icon = option === "local" ? HardDrive : Cloud;
				return (
					<label
						key={option}
						className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 has-checked:border-primary has-checked:bg-muted/40 has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:ring-2"
					>
						<Icon className="mt-0.5 size-4 shrink-0" />
						<span className="flex-1 text-sm font-medium">
							{option === "local" ? (
								<Trans>Local</Trans>
							) : (
								<Trans>Managed</Trans>
							)}
							<span className="mt-1 block text-xs font-normal text-muted-foreground">
								{option === "local" ? (
									<Trans>Stored only on this host.</Trans>
								) : (
									<Trans>Works on this machine and in cloud workspaces.</Trans>
								)}
							</span>
						</span>
						<input
							type="radio"
							name={group}
							checked={value === option}
							disabled={disabledOptions.includes(option)}
							onChange={() => onChange(option)}
							className="mt-1 accent-primary dark:scheme-dark"
						/>
					</label>
				);
			})}
			<p className="col-span-2 text-xs text-muted-foreground">
				{value === "local" ? (
					<Trans>
						Local accounts work on this host only. Use Managed for cloud
						workspaces.
					</Trans>
				) : (
					<>
						<Trans>Model calls go through Paradev's router.</Trans>{" "}
						<a
							href={`${COMPANY.DOCS_URL}/faq#model-calls`}
							target="_blank"
							rel="noopener noreferrer"
							className="text-primary hover:underline"
						>
							<Trans>Learn more</Trans>
						</a>
					</>
				)}
			</p>
		</fieldset>
	);
}
