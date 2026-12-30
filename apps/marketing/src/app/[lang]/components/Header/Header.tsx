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
			<div className="mx-auto flex h-16 items-center justify-between gap-4 xl:gap-7 px-5 sm:px-6">
				<div className="flex min-[72rem]:flex-1">
					<Link href="/" className="flex shrink-0">
						<ParadevLogo />
					</Link>
				</div>
				<div className="hidden min-[72rem]:block">
					<DesktopNav />
				</div>
				<div className="hidden flex-1 items-center justify-end gap-5 min-[72rem]:flex">
					{starCounter}
					<div className="flex items-center gap-3">{ctaButtons}</div>
				</div>
				<MobileNav ctaButtons={ctaButtons} starCounter={starCounter} />
			</div>
		</header>
	);
}
