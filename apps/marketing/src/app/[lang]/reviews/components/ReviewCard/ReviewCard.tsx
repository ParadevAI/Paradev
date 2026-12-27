import { Trans } from "@lingui/react/macro";
import { ReviewAvatar } from "./components/ReviewAvatar";

interface ReviewCardProps {
	author: string;
	role?: string;
	quote: string;
	avatar?: string;
	href?: string;
	investor?: boolean;
	translated?: boolean;
	directMessage?: boolean;
}

export function ReviewCard({
	author,
	role,
	quote,
	avatar,
	href,
	investor,
	translated,
	directMessage,
}: ReviewCardProps) {
	return (
		<figure className="mb-4 flex break-inside-avoid flex-col gap-4 border border-border bg-card p-4">
			<blockquote
				cite={href}
				className="whitespace-pre-line text-foreground text-sm leading-relaxed"
			>
				{quote}
			</blockquote>
			<figcaption className="flex items-center gap-2.5">
				<ReviewAvatar src={avatar} name={author} />
				<div className="min-w-0">
					{href ? (
						<a
							href={href}
							target="_blank"
							rel="noopener noreferrer"
							className="font-medium text-foreground text-sm underline-offset-4 hover:underline"
						>
							{author}
						</a>
					) : (
						<span className="font-medium text-foreground text-sm">
							{author}
						</span>
					)}
					<p className="mt-0.5 text-muted-foreground text-xs">
						{role}
						{investor && (
							<>
								{" · "}
								<Trans>Paradev investor</Trans>
							</>
						)}
						{directMessage && (
							<>
								{role && " · "}
								<Trans>Direct message</Trans>
							</>
						)}
						{translated && (
							<>
								{" · "}
								<Trans>Translated</Trans>
							</>
						)}
					</p>
				</div>
			</figcaption>
		</figure>
	);
}
