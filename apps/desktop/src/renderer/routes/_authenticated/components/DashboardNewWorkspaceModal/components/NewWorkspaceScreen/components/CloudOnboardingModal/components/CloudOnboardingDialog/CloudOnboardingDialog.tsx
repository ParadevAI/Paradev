import { Trans } from "@lingui/react/macro";
import { Dialog, DialogContent } from "@superset/ui/dialog";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import type { CloudOnboardingStep } from "../../types";
import { StepIndicator } from "./components/StepIndicator";

interface CloudOnboardingDialogProps {
	onClose: () => void;
	/** Only the steps still to do; finished ones are left out. */
	steps: readonly CloudOnboardingStep[];
	currentStep: CloudOnboardingStep | null;
	children: ReactNode;
	footer?: ReactNode;
	/** Time for the exit animation before onClose unmounts the dialog. */
	closeDelayMs?: number;
}

export function CloudOnboardingDialog({
	onClose,
	steps,
	currentStep,
	children,
	footer = null,
	closeDelayMs = 200,
}: CloudOnboardingDialogProps) {
	const [open, setOpen] = useState(true);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		if (open) return;
		const timer = setTimeout(() => onCloseRef.current(), closeDelayMs);
		return () => clearTimeout(timer);
	}, [open, closeDelayMs]);

	const focusedBeforeOpen = useRef(document.activeElement);
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	const [height, setHeight] = useState<number | null>(null);

	useLayoutEffect(() => {
		if (!content) return;
		const observer = new ResizeObserver(() => setHeight(content.offsetHeight));
		observer.observe(content);
		return () => observer.disconnect();
	}, [content]);

	return (
		<Dialog
			modal
			onOpenChange={(next) => {
				if (!next) setOpen(false);
			}}
			open={open}
		>
			<DialogContent
				className="top-[12vh] flex max-h-[calc(100dvh-12vh-1rem)] translate-y-0 flex-col gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-[480px]"
				onCloseAutoFocus={(event) => {
					const target = focusedBeforeOpen.current;
					if (!(target instanceof HTMLElement) || !target.isConnected) return;
					event.preventDefault();
					target.focus();
				}}
			>
				<div
					className="shrink-0 overflow-hidden transition-[height] duration-200 ease-out motion-reduce:transition-none"
					style={height === null ? undefined : { height }}
				>
					<div className="flex flex-col" ref={setContent}>
						{steps.length > 1 && currentStep && (
							<div className="flex flex-col gap-3 border-b border-border/70 bg-muted/20 px-5 pt-4 pb-3">
								<span className="text-xs font-medium text-muted-foreground">
									<Trans>Get started with cloud</Trans>
								</span>
								<StepIndicator currentStep={currentStep} steps={steps} />
							</div>
						)}
						{children}
						{footer}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
