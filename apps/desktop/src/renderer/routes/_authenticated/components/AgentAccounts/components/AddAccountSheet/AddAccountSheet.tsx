import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@superset/ui/sheet";
import { useEffect, useId, useState } from "react";
import { LuArrowLeft, LuChevronRight } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import type { AccountCredentialKind } from "../../utils/apiBilling";
import type { AccountAgent } from "../../utils/visibleQuotaAgents";
import { type StorageChoice, TokenStorage } from "../TokenStorage";
import { SignInMethod } from "./components/SignInMethod";

export interface AddAccountMethod {
	credentialKind: AccountCredentialKind;
	storage: StorageChoice;
	/** Set when the sign-in needs no further form, so the name is asked here. */
	name?: string;
}

export function AddAccountSheet({
	open,
	onOpenChange,
	agents,
	resume = null,
	onContinue,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	agents: AccountAgent[];
	/** Reopens on the options step with these choices, after Back from sign-in. */
	resume?: { agent: AccountAgent; method: AddAccountMethod } | null;
	onContinue: (agent: AccountAgent, method: AddAccountMethod) => void;
}) {
	const isDark = useIsDarkTheme();
	const [agent, setAgent] = useState<AccountAgent | null>(null);
	const [credentialKind, setCredentialKind] =
		useState<AccountCredentialKind>("subscription");
	const [storage, setStorage] = useState<StorageChoice>("managed");
	const [name, setName] = useState("work");
	const nameId = useId();
	const keyOnly = agent === "agy";
	const asksName = agent === "claude" && credentialKind === "subscription";

	useEffect(() => {
		if (!open) return;
		setAgent(resume?.agent ?? null);
		setName(resume?.method.name ?? "work");
		if (resume) {
			setCredentialKind(resume.method.credentialKind);
			setStorage(resume.method.storage);
		}
	}, [open, resume]);

	const pick = (next: AccountAgent) => {
		setAgent(next);
		setCredentialKind(next === "agy" ? "api_key" : "subscription");
		setStorage("managed");
	};

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent className="flex w-full flex-col gap-5 overflow-y-auto p-5 sm:max-w-xl">
				{agent && (
					<Button
						variant="ghost"
						size="sm"
						className="-ml-2 -mt-1 w-fit text-muted-foreground"
						onClick={() => setAgent(null)}
					>
						<LuArrowLeft className="size-3.5" />
						<Trans>Back</Trans>
					</Button>
				)}
				<SheetHeader className="p-0 pr-6">
					<SheetTitle>
						{agent ? (
							<Trans>Add {QUOTA_AGENT_LABELS[agent]} account</Trans>
						) : (
							<Trans>Add account</Trans>
						)}
					</SheetTitle>
					<SheetDescription className={agent ? "sr-only" : undefined}>
						<Trans>Choose a provider.</Trans>
					</SheetDescription>
				</SheetHeader>

				{agent ? (
					<>
						<SignInMethod
							value={credentialKind}
							onChange={setCredentialKind}
							disabledOptions={keyOnly ? ["subscription"] : []}
						/>
						<TokenStorage
							value={storage}
							onChange={setStorage}
							disabledOptions={keyOnly ? ["local"] : []}
						/>
						{asksName && (
							<div className="flex items-center gap-2">
								<label
									htmlFor={nameId}
									className="w-24 shrink-0 text-sm text-muted-foreground"
								>
									<Trans>Name</Trans>
								</label>
								<Input
									id={nameId}
									maxLength={100}
									value={name}
									onChange={(event) => setName(event.target.value)}
									className="h-9 min-w-0 flex-1 text-sm"
									placeholder="work"
								/>
							</div>
						)}
						<div className="mt-auto flex items-center justify-end gap-2 border-t pt-4">
							<Button
								variant="ghost"
								size="sm"
								onClick={() => onOpenChange(false)}
							>
								<Trans>Cancel</Trans>
							</Button>
							<Button
								size="sm"
								onClick={() =>
									onContinue(agent, {
										credentialKind,
										storage,
										...(asksName ? { name } : {}),
									})
								}
							>
								<Trans>Continue</Trans>
							</Button>
						</div>
					</>
				) : (
					<div className="flex flex-col gap-2">
						{agents.map((option) => {
							const icon = getPresetIcon(option, isDark);
							return (
								<button
									key={option}
									type="button"
									className="flex items-center gap-3 rounded-lg border p-3 text-left text-sm font-medium outline-none hover:bg-muted/40 focus-visible:ring-2"
									onClick={() => pick(option)}
								>
									<span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/50">
										{icon && <img src={icon} alt="" className="size-4" />}
									</span>
									<span className="flex-1">{QUOTA_AGENT_LABELS[option]}</span>
									<LuChevronRight className="size-4 text-muted-foreground" />
								</button>
							);
						})}
					</div>
				)}
			</SheetContent>
		</Sheet>
	);
}
