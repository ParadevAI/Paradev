import { useLingui } from "@lingui/react/macro";
import {
	activeSpeedOption,
	isFastOption,
	isToggleOption,
	isUltrafastOption,
} from "@superset/chat/core";
import type { SessionConfigOption } from "@superset/chat/protocol";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuPortal,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { FastForward, Settings2 } from "lucide-react";
import { type KeyboardEvent, useMemo, useRef } from "react";
import { LuBrain, LuCheck, LuChevronDown, LuZap } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import {
	MENU_PANEL_CLASS,
	MENU_ROW_CLASS,
	PILL_CHEVRON_CLASS,
	PILL_TRIGGER_CLASS,
} from "../../constants";
import { useOptimisticSelections } from "../../hooks/useOptimisticSelections";
import { currentLabel } from "../../utils/configOptionLabels";
import { EffortSliderCard } from "./components/EffortSliderCard";
import { ModelPanel } from "./components/ModelPanel";
import type { AgentSwitcher } from "./types";

export type ModelPickerProps = {
	configOptions: SessionConfigOption[];
	onSelect: (configId: string, value: string) => void;
	agentSwitcher?: AgentSwitcher;
	hideEffortLabel?: boolean;
	hideModelLabel?: boolean;
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

const TRAIT_ROW_CLASS = cn(
	MENU_ROW_CLASS,
	"[&>svg:last-child]:size-3 [&>svg:last-child]:text-muted-foreground/70",
);

export function ModelPicker({
	agentSwitcher,
	configOptions,
	hideEffortLabel,
	hideModelLabel,
	onOpenChange,
	onSelect,
	open,
}: ModelPickerProps) {
	const { t } = useLingui();
	const searchRef = useRef<HTMLInputElement>(null);
	const settingsRef = useRef<HTMLDivElement>(null);
	const isDark = useIsDarkTheme();
	const settled = useMemo(
		() => ({
			speed: activeSpeedOption(configOptions)?.id,
			...Object.fromEntries(
				configOptions.map((option) => [
					`option:${option.id}`,
					option.currentValue,
				]),
			),
		}),
		[configOptions],
	);
	const { shown, select } = useOptimisticSelections(settled);
	const options = useMemo(
		() =>
			configOptions.map((option) => {
				const value =
					isFastOption(option) || isUltrafastOption(option)
						? shown("speed") === option.id
							? "on"
							: "off"
						: (shown(`option:${option.id}`) ?? option.currentValue);
				return value === option.currentValue
					? option
					: { ...option, currentValue: value };
			}),
		[configOptions, shown],
	);
	const currentAgent = agentSwitcher?.agents.find(
		(agent) => agent.presetId === agentSwitcher.currentPresetId,
	);
	const agentIcon = agentSwitcher
		? getPresetIcon(
				currentAgent?.iconId ?? agentSwitcher.currentPresetId,
				isDark,
			)
		: undefined;
	const model = options.find(
		(option) => option.category === "model" && option.options.length > 0,
	);
	const canSwitchAgent = (agentSwitcher?.agents.length ?? 0) > 1;
	const settings = options.filter(
		(option) =>
			option.category !== "model" &&
			option.category !== "mode" &&
			option.options.length > 0,
	);
	const fast = settings.find(isFastOption);
	const ultrafast = settings.find(isUltrafastOption);
	const fastOn = fast?.currentValue === "on";
	const ultrafastOn = ultrafast?.currentValue === "on";
	const thinking = settings.find(
		(option) => option.id === "thinking" && isToggleOption(option),
	);
	const thinkingOn = thinking?.currentValue === "on";
	const effort = settings.find((option) => option.category === "thought_level");
	const choose = (configId: string, value: string) => {
		const commit = () => onSelect(configId, value);
		if (configId === fast?.id || configId === ultrafast?.id) {
			select("speed", value === "on" ? configId : "off", commit);
		} else {
			select(`option:${configId}`, value, commit);
		}
	};
	const rightToggle = ultrafast ?? thinking;
	const rows = settings.filter(
		(option) =>
			option !== effort &&
			(!effort || (option !== fast && option !== rightToggle)),
	);
	if (!model && settings.length === 0 && !canSwitchAgent) return null;
	const showsModels = Boolean(model) || canSwitchAgent;
	const currentAgentLabel = currentAgent?.label;
	const pillLabel =
		currentLabel(model) ??
		model?.label ??
		currentAgentLabel ??
		settings[0]?.label;
	const currentEffortLabel = currentLabel(effort);
	const effortLabel =
		currentEffortLabel === pillLabel ? undefined : currentEffortLabel;
	const modelLabelHidden = Boolean(hideModelLabel && agentIcon);
	const hiddenLabels = [
		modelLabelHidden ? pillLabel : null,
		hideEffortLabel ? effortLabel : null,
	]
		.filter(Boolean)
		.join(" · ");
	const pick = (option: SessionConfigOption, value: string) => {
		if (value !== option.currentValue) choose(option.id, value);
		onOpenChange(false);
	};
	// Radix traps Tab inside the menu, so the settings row below the model
	// panel is only reachable by hand: Tab past the last agent tab lands on
	// its first control, Tab past its last control returns to the search.
	const settingsControls = () =>
		Array.from(
			settingsRef.current?.querySelectorAll<HTMLElement>(
				'button:not([tabindex="-1"]), [data-slot="slider-thumb"], [role="menuitem"]',
			) ?? [],
		);
	const leavePanel = (direction: 1 | -1) => {
		const controls = settingsControls();
		(direction === 1 ? controls[0] : controls.at(-1))?.focus();
	};
	const onSettingsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== "Tab") return;
		event.preventDefault();
		event.stopPropagation();
		const controls = settingsControls();
		const next =
			controls.indexOf(document.activeElement as HTMLElement) +
			(event.shiftKey ? -1 : 1);
		if (next >= 0 && next < controls.length) {
			controls[next]?.focus();
		} else if (searchRef.current) {
			searchRef.current.focus();
		} else {
			controls.at(next < 0 ? -1 : 0)?.focus();
		}
	};

	return (
		<DropdownMenu onOpenChange={onOpenChange} open={open}>
			<DropdownMenuTrigger asChild>
				<button
					className={cn(PILL_TRIGGER_CLASS, "group")}
					title={hiddenLabels || undefined}
					type="button"
					data-footer-label
				>
					{agentIcon ? (
						<img
							alt=""
							className="size-3.5 shrink-0 object-contain"
							draggable={false}
							src={agentIcon}
						/>
					) : null}
					<span
						className={
							modelLabelHidden ? "sr-only" : "truncate text-foreground"
						}
						data-footer-label={modelLabelHidden ? undefined : true}
					>
						{pillLabel}
					</span>
					{effortLabel && hideEffortLabel ? (
						<>
							<Settings2
								aria-hidden="true"
								className="size-3.5 shrink-0 text-muted-foreground"
							/>
							<span className="sr-only">{effortLabel}</span>
						</>
					) : effortLabel ? (
						<span className="shrink-0 text-muted-foreground">
							{effortLabel}
						</span>
					) : null}
					{fastOn || ultrafastOn ? (
						<span
							className="flex shrink-0 items-center text-highlight"
							data-slot="fast-indicator"
						>
							{ultrafastOn ? (
								<FastForward
									aria-hidden="true"
									className="size-3.5 fill-current"
								/>
							) : (
								<LuZap aria-hidden="true" className="size-3.5 fill-current" />
							)}
							<span className="sr-only">
								{ultrafastOn
									? t({ message: "Ultrafast" })
									: t({ message: "Fast" })}
							</span>
						</span>
					) : null}
					{thinkingOn ? (
						<span
							className="flex shrink-0 items-center text-highlight"
							data-slot="thinking-indicator"
						>
							<LuBrain aria-hidden="true" className="size-3.5" />
							<span className="sr-only">{t({ message: "Thinking" })}</span>
						</span>
					) : null}
					<LuChevronDown className={PILL_CHEVRON_CLASS} />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				className={cn(
					MENU_PANEL_CLASS,
					"flex w-[296px] flex-col overflow-hidden p-0",
				)}
				side="top"
			>
				{showsModels ? (
					<ModelPanel
						agentSwitcher={
							agentSwitcher && {
								...agentSwitcher,
								onSwitch: (presetId, picked) => {
									onOpenChange(false);
									agentSwitcher.onSwitch(presetId, picked);
								},
							}
						}
						model={model}
						onLeave={settings.length > 0 ? leavePanel : undefined}
						onPick={(modelId) => {
							if (model) pick(model, modelId);
						}}
						searchRef={searchRef}
					/>
				) : null}
				{settings.length > 0 ? (
					<div
						className={cn(
							"flex flex-col gap-px p-1",
							showsModels && "border-t",
						)}
						onKeyDownCapture={onSettingsKeyDown}
						ref={settingsRef}
					>
						{effort ? (
							<EffortSliderCard
								effort={effort}
								fast={fast}
								ultrafast={ultrafast}
								onSelect={choose}
								thinking={thinking}
							/>
						) : null}
						{rows.map((option) => (
							<DropdownMenuSub key={option.id}>
								<DropdownMenuSubTrigger className={TRAIT_ROW_CLASS}>
									<span className="min-w-0 flex-1 truncate">
										{option.label}
									</span>
									<span className="max-w-28 truncate text-muted-foreground">
										{currentLabel(option)}
									</span>
								</DropdownMenuSubTrigger>
								{/* Portaled: the panel's backdrop-blur would otherwise contain and clip it. */}
								<DropdownMenuPortal>
									<DropdownMenuSubContent
										className={cn(MENU_PANEL_CLASS, "w-[200px]")}
									>
										{option.options.map((entry) => (
											<DropdownMenuItem
												className={MENU_ROW_CLASS}
												key={entry.id}
												onSelect={() => pick(option, entry.id)}
												title={entry.description}
											>
												<span className="min-w-0 flex-1 truncate">
													{entry.label}
												</span>
												{entry.id === option.currentValue ? (
													<LuCheck className="size-3.5 shrink-0" />
												) : null}
											</DropdownMenuItem>
										))}
									</DropdownMenuSubContent>
								</DropdownMenuPortal>
							</DropdownMenuSub>
						))}
					</div>
				) : null}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
