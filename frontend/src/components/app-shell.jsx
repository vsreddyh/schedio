import { useNavigate } from "react-router-dom";
import { LogOut, ChevronDown, UserRound } from "lucide-react";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "./ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { Skeleton } from "./ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

function initialsOf(name = "") {
  const parts = name.trim().split(/\s+/);
  if (!parts[0]) return "S";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AppTopbar({ user, onLogout, nav = [], active, search, actions, onProfile, onNavigate, userLoading = false }) {
  const navigate = useNavigate();
  // In-place tab shells (e.g. student home) switch content via onNavigate
  // instead of re-navigating to the same route; route-based shells (college,
  // recruiter) omit it and keep navigate(item.to).
  const go = (item) => {
    if (onNavigate) {
      onNavigate(item.key);
    } else {
      navigate(item.to);
    }
  };
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Brand />
        {search && (
          <div className="ml-2 hidden min-w-0 max-w-2xl flex-1 items-center md:flex">{search}</div>
        )}
        {nav.length > 0 && (
          <nav className="ml-2 hidden items-center gap-1 lg:flex" aria-label="Primary">
            {nav.map((item) => (
              <Button
                key={item.key}
                variant={active === item.key ? "secondary" : "ghost"}
                size="sm"
                onClick={() => go(item)}
                className="rounded-full font-medium"
              >
                {item.icon}
                {item.label}
              </Button>
            ))}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {actions}
          <ThemeToggle />
          {userLoading ? (
            <div className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2" role="status">
              <Skeleton className="h-8 w-8 rounded-full" aria-hidden="true" />
              <Skeleton className="hidden h-4 w-24 md:block" aria-hidden="true" />
              <span className="sr-only">Loading account…</span>
            </div>
          ) : user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2">
                  <Avatar className="h-8 w-8 ring-2 ring-primary/20">
                    {user.photo ? <AvatarImage src={user.photo} alt={user.name} /> : null}
                    <AvatarFallback className="bg-brand-gradient text-xs font-bold text-white">
                      {initialsOf(user.name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-[140px] truncate text-sm font-medium md:block">
                    {user.name || "Account"}
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-xl">
                <DropdownMenuLabel>
                  <div className="flex flex-col">
                    <span className="truncate text-sm font-semibold">{user.name}</span>
                    {user.email && <span className="truncate text-xs text-muted-foreground">{user.email}</span>}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {onProfile && (
                  <DropdownMenuItem onClick={onProfile}>
                    <UserRound className="h-4 w-4" />
                    View profile
                  </DropdownMenuItem>
                )}
                {nav.map((item) => (
                  <DropdownMenuItem key={item.key} onClick={() => go(item)} className="lg:hidden">
                    {item.icon}
                    {item.label}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem onClick={onLogout} className="text-destructive focus:text-destructive">
                  <LogOut className="h-4 w-4" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => navigate("/SignIn")} className="rounded-full">
                Sign in
              </Button>
              <Button size="sm" onClick={() => navigate("/wru")} className="rounded-full shadow-lg shadow-indigo-600/25">
                Get started
              </Button>
            </>
          )}
        </div>
      </div>
      {search && (
        <div className="border-t border-border/60 px-4 py-2 md:hidden">{search}</div>
      )}
      {nav.length > 0 && (
        <div className="border-t border-border/60 px-2 py-1.5 sm:px-4 sm:py-2 lg:hidden">
          {/* Phones: one equal column per item with the icon above a short
            label, like a mobile tab bar — every destination stays visible
            with no hidden horizontal scroll to discover (#186). sm and up
            keep the pill row. */}
          <div
            className="grid gap-1 sm:flex sm:gap-1.5 sm:overflow-x-auto"
            style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
          >
            {nav.map((item) => (
              <Button
                key={item.key}
                variant={active === item.key ? "secondary" : "ghost"}
                size="sm"
                onClick={() => go(item)}
                aria-current={active === item.key ? "page" : undefined}
                title={item.label}
                className="h-auto min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-[11px] font-medium leading-tight sm:h-8 sm:w-auto sm:flex-row sm:gap-2 sm:rounded-full sm:px-3 sm:py-0 sm:text-[13px]"
              >
                {item.icon}
                <span className="max-w-full truncate">{item.label}</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}

export function AppShell({ user, onLogout, nav, active, search, actions, onProfile, onNavigate, userLoading = false, children, wide = false }) {
  return (
    <div className="min-h-screen bg-[radial-gradient(1200px_400px_at_50%_-80px,oklch(0.4889_0.2178_277.04/0.12),transparent),radial-gradient(900px_320px_at_90%_0px,oklch(0.6549_0.1819_275.87/0.1),transparent)] dark:bg-[radial-gradient(1200px_400px_at_50%_-80px,oklch(0.6549_0.1819_275.87/0.14),transparent)]">
      <AppTopbar user={user} onLogout={onLogout} nav={nav} active={active} search={search} actions={actions} onProfile={onProfile} onNavigate={onNavigate} userLoading={userLoading} />
      <main className={`mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 ${wide ? "max-w-[1400px]" : "max-w-7xl"}`}>
        {children}
      </main>
    </div>
  );
}
