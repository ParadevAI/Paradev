import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { useLocalizeHref } from "@/app/[lang]/hooks/useLocalizeHref";
import { usePlatform } from "@/app/[lang]/hooks/useOS";
import { track } from "@/lib/analytics";
import { ANSWER_BUTTON_ID, COMMAND_FILTER_ID } from "../../../../constants";
import { type PageKeyAction, pageKeyAction } from "./pageKeyAction";

const MODAL_SELECTOR = 'dialog[open], [aria-modal="true"]';
const BUSY_SELECTOR =
	'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]';
const PRESSABLE_SELECTOR = "a, button, summary";
const HEADER_HEIGHT = 64;
const STATUS_LINE_HEIGHT = 44;

function isOnScreen(element: HTMLElement): boolean {
	const { top, bottom } = element.getBoundingClientRect();
	return (
		top > HEADER_HEIGHT && bottom < window.innerHeight - STATUS_LINE_HEIGHT
	);
}

function copyTargets(): HTMLElement[] {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-yank]"),
	).filter((element) => element.offsetParent !== null);
}

function focusedOrFirstOnScreen(targets: HTMLElement[]): number {
	const onScreen = targets.filter(isOnScreen);
	const target =
		onScreen.find((element) => element === document.activeElement) ??
		onScreen[0];
	return target ? targets.indexOf(target) : -1;
}

function moveTo(element: HTMLElement | undefined) {
	element?.focus({ preventScroll: true });
	element?.scrollIntoView({ block: "center" });
}

interface PageKeysOptions {
	enabled: boolean;
	onHelp: () => void;
}

export function usePageKeys({ enabled, onHelp }: PageKeysOptions) {
	const router = useRouter();
	const localizeHref = useLocalizeHref();
	const { platform } = usePlatform();

	const run = useEffectEvent((action: PageKeyAction) => {
		switch (action.type) {
			case "window": {
				const element = document.getElementById(action.id);
				element?.focus({ preventScroll: true });
				element?.scrollIntoView();
				return;
			}
			case "move": {
				const targets = copyTargets();
				const from = focusedOrFirstOnScreen(targets);
				const focused = targets[from] === document.activeElement;
				moveTo(targets[focused ? from + action.step : from]);
				return;
			}
			case "copy": {
				const targets = copyTargets();
				targets[focusedOrFirstOnScreen(targets)]?.click();
				return;
			}
			case "filter":
				document.getElementById(COMMAND_FILTER_ID)?.focus();
				return;
			case "download":
				track("download_clicked", { platform, source: "hero" });
				router.push(localizeHref("/download"));
				return;
			case "answer": {
				const button = document.getElementById(ANSWER_BUTTON_ID);
				if (button && isOnScreen(button)) button.click();
				return;
			}
			case "help":
				onHelp();
		}
	});

	useEffect(() => {
		if (!enabled) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.isComposing) return;
			const action = pageKeyAction(event);
			if (!action || document.querySelector(MODAL_SELECTOR)) return;
			const taken =
				action.type === "answer"
					? `${BUSY_SELECTOR}, ${PRESSABLE_SELECTOR}`
					: BUSY_SELECTOR;
			if (event.target instanceof Element && event.target.closest(taken)) {
				return;
			}
			event.preventDefault();
			run(action);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [enabled]);
}
