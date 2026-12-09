import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@superset/ui/hover-card";
import {
	type ReactNode,
	type Ref,
	type RefObject,
	useImperativeHandle,
	useRef,
	useState,
} from "react";

const MAX_WIDTH = "27rem";
const EDGE_PX = 8;
const ROW_INSET_PX = 8;

export type PromptPreviewHandle = { toggle: () => void; close: () => void };

export function PromptPreview({
	ref,
	rowRef,
	text,
	children,
}: {
	ref?: Ref<PromptPreviewHandle>;
	rowRef: RefObject<HTMLElement | null>;
	text: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const [rowWidth, setRowWidth] = useState(0);
	const pinnedRef = useRef(false);
	const triggerRef = useRef<HTMLSpanElement>(null);

	const show = (pinned: boolean) => {
		pinnedRef.current = pinned;
		setRowWidth(rowRef.current?.getBoundingClientRect().width ?? 0);
		setOpen(true);
	};
	const close = () => {
		pinnedRef.current = false;
		setOpen(false);
	};
	const toggle = () => (open && pinnedRef.current ? close() : show(true));

	useImperativeHandle(ref, () => ({ toggle, close }));

	return (
		<HoverCard
			onOpenChange={(next) => {
				if (next) show(pinnedRef.current);
				else if (!pinnedRef.current) close();
			}}
			open={open}
		>
			<HoverCardTrigger asChild>
				{/* biome-ignore lint/a11y/noStaticElementInteractions: Space on the row opens the preview from the keyboard */}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: Space on the row opens the preview from the keyboard */}
				<span
					className="min-w-0 flex-1 truncate"
					data-prompt-text
					onClick={toggle}
					ref={triggerRef}
				>
					{children}
				</span>
			</HoverCardTrigger>
			<HoverCardContent
				align="start"
				alignOffset={-ROW_INSET_PX}
				className="max-h-[min(24rem,var(--radix-hover-card-content-available-height))] overflow-y-auto whitespace-pre-wrap p-3 text-sm wrap-anywhere select-text"
				collisionPadding={EDGE_PX}
				data-prompt-preview
				onEscapeKeyDown={(event) => {
					event.stopPropagation();
					pinnedRef.current = false;
				}}
				onPointerDownOutside={(event) => {
					const target = event.target;
					if (target instanceof Node && triggerRef.current?.contains(target))
						event.preventDefault();
					else pinnedRef.current = false;
				}}
				side="top"
				style={{
					width: `min(${MAX_WIDTH}, ${rowWidth ? `${rowWidth}px` : MAX_WIDTH}, var(--radix-hover-card-content-available-width))`,
				}}
			>
				{text}
			</HoverCardContent>
		</HoverCard>
	);
}
