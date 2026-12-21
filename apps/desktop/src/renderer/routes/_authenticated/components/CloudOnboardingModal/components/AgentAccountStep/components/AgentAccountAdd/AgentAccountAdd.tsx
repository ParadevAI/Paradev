import { Trans, useLingui } from "@lingui/react/macro";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { Button } from "@superset/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { RadioGroup } from "@superset/ui/radio-group";
import { type ReactNode, useState } from "react";
import { LuArrowLeft } from "react-icons/lu";
import type { AgentAccountMethod, CloudAccountAgent } from "../../types";
import { MethodOption } from "./components/MethodOption";
import {
	ADD_METHODS,
	API_KEY_PROVIDERS,
	DEFAULT_ADD_METHODS,
} from "./constants";

interface AgentAccountAddProps {
	agent: CloudAccountAgent;
	/** A sign-in in progress; it takes the place of the method list. */
	panel?: ReactNode;
	isSaving?: boolean;
	error?: string | null;
	sendsOnSave?: boolean;
	onSubmit: (method: AgentAccountMethod, value: string) => void;
	onBack: () => void;
	onSkip?: () => void;
}

export function AgentAccountAdd({
	agent,
	panel = null,
	isSaving = false,
	error = null,
	sendsOnSave = false,
	onSubmit,
	onBack,
	onSkip,
}: AgentAccountAddProps) {
	const { t } = useLingui();
	const agentLabel = agent.label;
	const methods = ADD_METHODS[agent.id] ?? DEFAULT_ADD_METHODS;
	const [method, setMethod] = useState<AgentAccountMethod>(
		methods[0] ?? "api-key",
	);
	const [value, setValue] = useState("");
	const needsValue = method === "setup-token" || method === "api-key";
	const apiKeyProvider = API_KEY_PROVIDERS[agent.id];
	const providerName = apiKeyProvider?.name;

	const valueInput = (placeholder: string) => (
		<Input
			autoComplete="off"
			autoFocus
			className="h-8 font-mono text-xs"
			onChange={(event) => setValue(event.target.value)}
			placeholder={placeholder}
			type="password"
			value={value}
		/>
	);

	const optionText = (
		option: AgentAccountMethod,
	): { title: ReactNode; detail: ReactNode; input?: ReactNode } => {
		switch (option) {
			case "claude-sign-in":
				return {
					title: <Trans>Sign in with Claude</Trans>,
					detail: <Trans>Opens your browser. Uses your Claude plan.</Trans>,
				};
			case "setup-token":
				return {
					title: <Trans>Paste a setup token</Trans>,
					detail: (
						<Trans>
							Run <code className="font-mono">claude setup-token</code> in a
							terminal and paste the token.
						</Trans>
					),
					input: valueInput("sk-ant-oat01-…"),
				};
			case "chatgpt-sign-in":
				return {
					title: <Trans>Sign in with ChatGPT</Trans>,
					detail: (
						<Trans>Uses your ChatGPT plan. You approve a short code.</Trans>
					),
				};
			case "api-key":
				return {
					title: <Trans>Use an API key</Trans>,
					detail: (
						<>
							{providerName ? (
								<Trans>Pay per token with your {providerName} API key.</Trans>
							) : (
								<Trans>Pay per token with your API key.</Trans>
							)}
							{apiKeyProvider && (
								<>
									{" "}
									<a
										className="text-foreground underline underline-offset-2"
										href={apiKeyProvider.keysUrl}
										rel="noreferrer"
										target="_blank"
									>
										<Trans>Get a key</Trans>
									</a>
								</>
							)}
						</>
					),
					input: valueInput(apiKeyProvider?.placeholder ?? "API key"),
				};
		}
	};

	return (
		<>
			<DialogHeader className="px-5 pt-5 pb-4 text-left">
				<div className="flex items-center gap-2">
					<Button
						aria-label={t({ message: "Back to agents" })}
						className="-ml-1.5 size-7 text-muted-foreground"
						disabled={isSaving}
						onClick={onBack}
						size="icon"
						variant="ghost"
					>
						<LuArrowLeft className="size-4" />
					</Button>
					<DialogTitle className="text-base leading-tight">
						<Trans>Add an account for {agentLabel}</Trans>
					</DialogTitle>
				</div>
				<DialogDescription className="text-sm leading-snug">
					<Trans>
						Cloud workspaces use this account when they run {agentLabel}.
					</Trans>
				</DialogDescription>
			</DialogHeader>
			{panel === null ? (
				<>
					<div className="px-5 pb-5">
						<RadioGroup
							className="gap-0 divide-y divide-border overflow-hidden rounded-md border border-border"
							onValueChange={(next) => {
								setMethod(next as AgentAccountMethod);
								setValue("");
							}}
							value={method}
						>
							{methods.map((option) => {
								const text = optionText(option);
								return (
									<MethodOption
										detail={text.detail}
										key={option}
										selected={method === option}
										title={text.title}
										value={option}
									>
										{text.input}
									</MethodOption>
								);
							})}
						</RadioGroup>
					</div>
					<DialogFooter className="items-center border-t border-border/70 bg-muted/20 px-5 py-3">
						<span className="flex-1">
							{error && (
								<span
									{...recordingMaskProps}
									className="text-xs text-destructive"
									role="alert"
								>
									{error}
								</span>
							)}
						</span>
						{onSkip && (
							<Button
								disabled={isSaving}
								onClick={onSkip}
								size="sm"
								variant="ghost"
							>
								<Trans>Skip</Trans>
							</Button>
						)}
						<Button
							disabled={isSaving || (needsValue && !value.trim())}
							onClick={() => onSubmit(method, value.trim())}
							size="sm"
						>
							{isSaving
								? t({ message: "Saving…" })
								: !needsValue
									? t({ message: "Sign in" })
									: sendsOnSave
										? t({ message: "Save and send" })
										: t({ message: "Save" })}
						</Button>
					</DialogFooter>
				</>
			) : (
				<div className="px-5 pb-5">{panel}</div>
			)}
		</>
	);
}
