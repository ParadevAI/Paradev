interface ChangeCountProps {
	added: number;
	removed: number;
}

export function ChangeCount({ added, removed }: ChangeCountProps) {
	return (
		<span className="whitespace-nowrap">
			<span className="text-(color:--tty-green)">+{added}</span>
			{removed > 0 && (
				<span className="text-(color:--tty-red)"> -{removed}</span>
			)}
		</span>
	);
}
