import { Trans } from "@lingui/react/macro";

interface JoinWaitlistButtonProps {
	onClick: () => void;
	size?: "sm" | "md";
	className?: string;
}

export function JoinWaitlistButton({
	onClick,
	size = "md",
	className = "",
}: JoinWaitlistButtonProps) {
	const sizeClasses = size === "sm" ? "site-button-small" : "";

	return (
		<button
			type="button"
			onClick={onClick}
			className={`site-button ${sizeClasses} ${className}`}
		>
			<Trans>Join waitlist</Trans>
		</button>
	);
}
