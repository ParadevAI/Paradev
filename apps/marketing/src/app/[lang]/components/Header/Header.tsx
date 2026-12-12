import Link from "next/link";
import { ParadevLogo } from "../ParadevLogo";
import { DesktopNav } from "./components/DesktopNav";
import { MobileNav } from "./components/MobileNav";

interface HeaderProps {
	ctaButtons: React.ReactNode;
	starCounter?: React.ReactNode;
}

export function Header({ ctaButtons, starCounter }: HeaderProps) {
	return (
		<header className="paper sticky top-0 z-50 bg-background">
			<div className="mx-auto flex h-[3.625rem] max-w-7xl items-center justify-between gap-4 xl:gap-7 px-5 sm:px-8 after:absolute after:inset-x-5 after:bottom-0 after:mx-auto after:max-w-[76rem] after:border-b after:border-border sm:after:inset-x-8">
				<Link
					href="/"
					className="flex shrink-0 transition-opacity hover:opacity-75"
				>
					<ParadevLogo />
				</Link>
				<div className="hidden min-[72rem]:block">
					<DesktopNav />
				</div>
				<div className="ml-auto hidden items-center gap-5 min-[72rem]:flex">
					{starCounter}
					<div className="flex items-center gap-3">{ctaButtons}</div>
				</div>
				<MobileNav ctaButtons={ctaButtons} starCounter={starCounter} />
			</div>
		</header>
	);
}
