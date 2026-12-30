export function ParadevMark({ className = "" }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 17 23"
			fill="currentColor"
			className={`shrink-0 ${className}`}
		>
			<path d="M2.867 4.586H4.587V20.066L1.72 22.933H0V7.453Z" />
			<path d="M4.587 2.867L7.454 0H13.187V1.72L10.32 4.587H4.587Z" />
			<path d="M11.467 5.734L14.334 2.867H16.054V8.601L13.187 11.467H11.467Z" />
			<path d="M1.72 14.335L4.586 11.469H11.466V13.189L8.6 16.055H1.72Z" />
		</svg>
	);
}
