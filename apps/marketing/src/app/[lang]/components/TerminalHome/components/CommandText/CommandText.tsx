import { cn } from "@superset/ui/utils";
import { type TokenKind, tokenize } from "./tokenize";

const TOKEN_CLASS: Record<TokenKind, string> = {
	keyword: "text-brand-light",
	program: "text-foreground",
	flag: "text-(color:--tty-dim)",
	string: "text-(color:--tty-sand)",
	variable: "text-brand-light",
	operator: "text-(color:--tty-dim)",
	text: "text-foreground",
};

interface CommandTextProps {
	command: string;
}

export function CommandText({ command }: CommandTextProps) {
	let offset = 0;
	return tokenize(command).map((token) => {
		const key = offset;
		offset += token.text.length;
		if (token.text.trim() === "") return token.text;
		return (
			<span
				key={key}
				className={cn(
					TOKEN_CLASS[token.kind],
					!/\s|:\/\//.test(token.text) && "whitespace-nowrap",
				)}
			>
				{token.text}
			</span>
		);
	});
}
