"use client";

import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { cn } from "@superset/ui/utils";
import {
	createContext,
	type KeyboardEventHandler,
	type ReactNode,
	type Ref,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { carriesFiles, droppedFiles } from "../../utils/draggedFiles";
import { isDropHandled, markDropHandled } from "../../utils/handledDrops";

type DropZoneContextValue = {
	register(sink: (files: File[]) => void): () => void;
};

const ComposerDropZoneContext = createContext<DropZoneContextValue | null>(
	null,
);

export function useComposerDropZone(): DropZoneContextValue | null {
	return useContext(ComposerDropZoneContext);
}

export type ComposerDropZoneProps = {
	children: ReactNode;
	label?: string;
	className?: string;
	"data-theme-surface"?: string;
	ref?: Ref<HTMLDivElement>;
	onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
};

export function ComposerDropZone({
	children,
	label = i18n._(
		msg({
			message: "Drop files to attach",
		}),
	),
	className,
	"data-theme-surface": themeSurface,
	ref,
	onKeyDown,
}: ComposerDropZoneProps) {
	const sinkRef = useRef<((files: File[]) => void) | null>(null);
	const [isDraggingFiles, setIsDraggingFiles] = useState(false);
	const dragEndTimerRef = useRef<number | null>(null);

	const clearDragEndTimer = () => {
		if (dragEndTimerRef.current !== null)
			window.clearTimeout(dragEndTimerRef.current);
		dragEndTimerRef.current = null;
	};

	useEffect(
		() => () => {
			if (dragEndTimerRef.current !== null)
				window.clearTimeout(dragEndTimerRef.current);
		},
		[],
	);

	const contextValue = useMemo<DropZoneContextValue>(
		() => ({
			register(sink) {
				sinkRef.current = sink;
				return () => {
					if (sinkRef.current === sink) sinkRef.current = null;
				};
			},
		}),
		[],
	);

	return (
		<ComposerDropZoneContext.Provider value={contextValue}>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: drag-and-drop target; keyboard users attach via the composer's file picker */}
			<div
				className={cn("relative", className)}
				data-theme-surface={themeSurface}
				onKeyDown={onKeyDown}
				ref={ref}
				onDragOver={(event) => {
					if (!carriesFiles(event.dataTransfer)) return;
					event.preventDefault();
					setIsDraggingFiles(true);
					clearDragEndTimer();
					dragEndTimerRef.current = window.setTimeout(
						() => setIsDraggingFiles(false),
						200,
					);
				}}
				onDrop={(event) => {
					clearDragEndTimer();
					setIsDraggingFiles(false);
					if (isDropHandled(event.nativeEvent)) return;
					const sink = sinkRef.current;
					const files = droppedFiles(event.dataTransfer);
					if (!sink || files.length === 0) return;
					event.preventDefault();
					markDropHandled(event.nativeEvent);
					sink(files);
				}}
			>
				{children}
				<div
					aria-hidden={!isDraggingFiles}
					className={cn(
						"pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-primary/10 transition-opacity duration-150 motion-reduce:transition-none",
						isDraggingFiles ? "opacity-100" : "opacity-0",
					)}
				>
					<span
						className={cn(
							"inline-flex items-center rounded-md border border-border/50 bg-secondary px-3 py-1 text-sm text-foreground shadow transition-transform duration-150 motion-reduce:transition-none",
							isDraggingFiles ? "scale-100" : "scale-95",
						)}
					>
						{label}
					</span>
				</div>
			</div>
		</ComposerDropZoneContext.Provider>
	);
}
