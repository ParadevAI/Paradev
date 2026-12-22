"use client";

import {
	CircleCheckIcon,
	InfoIcon,
	Loader2Icon,
	OctagonXIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps, toast } from "sonner";
import { SpinningIcon } from "../../atoms/SpinningIcon";
import "./sonner.css";

const Toaster = ({ ...props }: ToasterProps) => {
	const { theme = "system" } = useTheme();

	return (
		<Sonner
			closeButton
			theme={theme as ToasterProps["theme"]}
			className="toaster group"
			icons={{
				success: <CircleCheckIcon className="size-4" />,
				info: <InfoIcon className="size-4" />,
				warning: <TriangleAlertIcon className="size-4" />,
				error: <OctagonXIcon className="size-4" />,
				loading: (
					// Sonner offsets a toast's svg with a margin; keep it on the box that spins.
					<SpinningIcon
						icon={Loader2Icon}
						className="size-4 animate-spin ml-[var(--toast-svg-margin-start)] mr-[var(--toast-svg-margin-end)] [&>svg]:!m-0"
					/>
				),
			}}
			toastOptions={{
				style: {
					userSelect: "text",
					WebkitUserSelect: "text",
					maxHeight: "var(--toast-max-height)",
				},
				classNames: {
					toast: "group/toast overflow-hidden data-[styled=true]:pe-10!",
					closeButton:
						"start-auto! end-2! top-2! transform-none! [@media(hover:hover)]:opacity-0 group-hover/toast:opacity-100! group-focus-within/toast:opacity-100!",
					description: "overflow-y-auto",
				},
			}}
			style={
				{
					"--normal-bg": "var(--popover)",
					"--normal-text": "var(--popover-foreground)",
					"--normal-border": "var(--border)",
					"--border-radius": "var(--radius)",
					"--toast-max-height": "80dvh",
				} as React.CSSProperties
			}
			{...props}
		/>
	);
};

export { Toaster, toast };
