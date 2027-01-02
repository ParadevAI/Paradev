"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import {
	type KeyboardEvent,
	useLayoutEffect,
	useReducer,
	useRef,
	useState,
} from "react";
import { Platform, usePlatform } from "@/app/[lang]/hooks/useOS";
import { INITIAL_STATE, pressBinding } from "./appState";
import {
	type Binding,
	chordCaption,
	type Keymap,
	LAYERS,
	layerBindings,
	type Modifier,
	SPOKEN_MODIFIERS,
	toggleModifier,
	typedKeyId,
} from "./bindings";
import { AppView } from "./components/AppView";
import { Keyboard } from "./components/Keyboard";
import { findNextKey } from "./findNextKey";
import { useHeldModifiers } from "./hooks/useHeldModifiers";

interface Press {
	key: string;
	caption: string;
	label: Binding["label"];
}

export function KeyboardDemo() {
	const { t } = useLingui();
	const { platform } = usePlatform();
	const keymap: Keymap = platform === Platform.Linux ? "linux" : "mac";
	const layers = LAYERS[keymap];
	const held = useHeldModifiers();
	const [selected, setSelected] = useState("");
	const [state, dispatch] = useReducer(pressBinding, INITIAL_STATE);
	const [last, setLast] = useState<Press>();
	const toolbarRef = useRef<HTMLDivElement>(null);
	const focusedKey = useRef<string>(undefined);

	// A change of layer can remove the focused key, and bring it back later.
	useLayoutEffect(() => {
		const toolbar = toolbarRef.current;
		const key = focusedKey.current;
		if (!toolbar || !key) return;
		const { activeElement } = document;
		if (activeElement !== toolbar && toolbar.contains(activeElement)) return;
		const button = toolbar.querySelector<HTMLElement>(
			`button[data-key="${key}"]`,
		);
		(button ?? toolbar).focus({ preventScroll: true });
	});

	const layer = (
		layers.find(({ id }) => id === held) ??
		layers.find(({ id }) => id === selected) ??
		layers[0]
	)?.id;
	if (!layer) return null;
	const bindings = layerBindings(keymap, layer);

	const press = (key: string) => {
		const binding = bindings.get(key);
		if (!binding) return;
		dispatch({
			bindingId: binding.id,
			digit: Number(key) || undefined,
			keymap,
		});
		setLast({
			key,
			caption: chordCaption(keymap, `${layer}+${key}`),
			label: binding.label,
		});
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const next = findNextKey(event.currentTarget, event.key);
		const typed = typedKeyId(event.key);
		if (!next && !typed) return;
		event.preventDefault();
		if (next) next.focus();
		else if (typed) press(typed);
	};

	return (
		<div>
			<AppView state={state} keymap={keymap} />
			<div
				ref={toolbarRef}
				role="toolbar"
				aria-label={t({ message: "Keyboard Shortcuts" })}
				tabIndex={-1}
				onKeyDown={onKeyDown}
				onFocus={({ target }) => {
					focusedKey.current = target.dataset.key ?? focusedKey.current;
				}}
				onBlur={() => {
					focusedKey.current = undefined;
				}}
				className="focus-visible:outline-2 focus-visible:outline-brand focus-visible:-outline-offset-2"
			>
				<div className="flex items-center gap-4 border-(color:--tty-line) border-t text-[0.8125rem]">
					<fieldset className="flex">
						<legend className="sr-only">
							<Trans>Modifier keys</Trans>
						</legend>
						{layers.map(({ id, caption }) => (
							<button
								key={id}
								type="button"
								data-key={id}
								aria-label={id
									.split("+")
									.map((name) => SPOKEN_MODIFIERS[keymap][name as Modifier])
									.join(" ")}
								aria-pressed={id === layer}
								onClick={() => setSelected(id)}
								className={cn(
									"h-11 min-w-12 border-(color:--tty-line) border-r px-3 outline-none transition-colors focus-visible:bg-foreground focus-visible:text-background sm:min-w-16",
									id === layer
										? "bg-brand text-black"
										: "text-muted-foreground hover:bg-foreground/10",
								)}
							>
								{caption}
							</button>
						))}
					</fieldset>
					<output className="pr-4 text-muted-foreground max-sm:text-[0.6875rem] max-sm:leading-[0.875rem]">
						{last ? (
							<>
								<kbd className="mr-[1ch] font-[inherit] text-brand-light">
									{last.caption}
								</kbd>
								<span className="text-foreground">{t(last.label)}</span>
							</>
						) : (
							<Trans>Pick a lit key to try it.</Trans>
						)}
					</output>
				</div>
				<Keyboard
					keymap={keymap}
					bindings={bindings}
					layer={layer}
					lastKey={last?.key}
					onPress={press}
					onModifier={(modifier) =>
						setSelected(toggleModifier(keymap, layer, modifier))
					}
				/>
			</div>
		</div>
	);
}
