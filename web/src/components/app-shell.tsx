"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, Plus } from "lucide-react";

import { Brand, BrandMark } from "@/components/brand";
import { ProfileMenu } from "@/components/profile-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/new", label: "New interview", icon: Plus },
  { href: "/interviews", label: "Interviews", icon: History },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 flex h-dvh w-16 shrink-0 flex-col border-r border-border bg-sidebar md:w-60">
        <div className="flex h-16 items-center px-4 md:px-5">
          <Link href="/interviews" aria-label="Turtle home" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Brand className="hidden md:flex" />
            <BrandMark className="md:hidden" />
          </Link>
        </div>
        <nav aria-label="Main" className="mt-4 grid gap-1 px-3">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            const isPrimary = href === "/new";
            return (
              <Tooltip key={href}>
                <TooltipTrigger
                  render={<Link href={href} aria-current={active ? "page" : undefined} />}
                  className={cn(
                      "group relative flex h-10 items-center gap-3 rounded-lg px-2.5 text-[14.5px] font-medium outline-none transition-colors",
                      "focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-sidebar-accent text-foreground"
                        : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-md",
                      isPrimary ? "bg-primary text-primary-foreground" : "",
                    )}
                  >
                    <Icon className="size-[17px]" strokeWidth={isPrimary ? 2.4 : 2} />
                  </span>
                  <span className="hidden md:inline">{label}</span>
                </TooltipTrigger>
                <TooltipContent side="right" className="md:hidden">
                  {label}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </nav>
        <p className="mt-auto hidden px-5 pb-5 text-xs leading-relaxed text-muted-foreground md:block">
          Runs locally. Audio and transcripts stay on this machine.
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-end bg-background/85 px-5 backdrop-blur md:px-8">
          <ProfileMenu />
        </header>
        <main className="flex-1 px-5 pb-16 md:px-10">{children}</main>
      </div>
    </div>
  );
}
