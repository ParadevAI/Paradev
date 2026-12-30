import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@superset/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { useId, useState } from "react";
import {
	HiCheck,
	HiChevronDown,
	HiOutlineBuildingOffice2,
} from "react-icons/hi2";
import { MAX_GITHUB_LOGINS } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/normalizeGithubLogins";

interface OrganizationFilterProps {
	organizations: string[];
	value: string | null;
	onChange: (value: string | null) => void;
}

export function OrganizationFilter({
	organizations,
	value,
	onChange,
}: OrganizationFilterProps) {
	const { t } = useLingui();
	const labelId = useId();
	const buttonId = useId();
	const [search, setSearch] = useState("");
	const selected = value?.split(",") ?? [];
	const all = t({ message: "All organizations" });
	const label = selected.length ? selected.join(", ") : all;
	const query = search.trim().replace(/^@/, "").toLowerCase();
	const filtered = organizations.filter((owner) =>
		owner.toLowerCase().includes(query),
	);

	return (
		<div className="flex items-center justify-between gap-2">
			<span id={labelId} className="pl-1 text-xs text-muted-foreground">
				<Trans>Organization</Trans>
			</span>
			<Popover
				onOpenChange={(open) => {
					if (!open) setSearch("");
				}}
			>
				<PopoverTrigger asChild>
					<Button
						variant="ghost"
						size="sm"
						id={buttonId}
						aria-labelledby={`${labelId} ${buttonId}`}
						title={label}
						className="h-8 max-w-44 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
					>
						<HiOutlineBuildingOffice2 className="size-4 shrink-0" />
						<span className="truncate text-sm">{label}</span>
						<HiChevronDown className="size-3 shrink-0" />
					</Button>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-64 p-0">
					<Command shouldFilter={false}>
						<CommandInput
							placeholder={t({ message: "Search" })}
							value={search}
							onValueChange={setSearch}
						/>
						<CommandList className="max-h-72">
							<CommandEmpty>
								<Trans>No results found.</Trans>
							</CommandEmpty>
							<CommandGroup>
								{!query && (
									<CommandItem
										aria-checked={!value}
										onSelect={() => onChange(null)}
									>
										{all}
										{!value && (
											<HiCheck className="ml-auto size-3.5 shrink-0" />
										)}
									</CommandItem>
								)}
								{filtered.map((owner) => {
									const index = selected.findIndex(
										(login) => login.toLowerCase() === owner.toLowerCase(),
									);
									const checked = index !== -1;
									return (
										<CommandItem
											key={owner}
											aria-checked={checked}
											disabled={
												!checked && selected.length >= MAX_GITHUB_LOGINS
											}
											onSelect={() => {
												const next = checked
													? selected.filter((_, i) => i !== index)
													: [...selected, owner];
												onChange(next.join(",") || null);
												setSearch("");
											}}
										>
											<span className="truncate">{owner}</span>
											{checked && (
												<HiCheck className="ml-auto size-3.5 shrink-0" />
											)}
										</CommandItem>
									);
								})}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
		</div>
	);
}
