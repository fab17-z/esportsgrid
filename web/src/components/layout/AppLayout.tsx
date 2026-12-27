import { Award, Cog, BookOpen, Store, FileSignature, Scale, CalendarDays, Lock, Megaphone, Network as NetworkIcon, Bell, Building2, Fingerprint, ShieldCheck,  ClipboardList, Gauge, LayoutDashboard, LogOut, Menu, ScrollText, Shield, Swords, Trophy, UserRound, Users, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Announcement } from "@/components/Announcement";
import { Logo } from "@/components/shared";
import { Avatar } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean };

function useUnread(enabled: boolean) {
  return useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: async () => (await api.get<unknown[]>("/notifications?pageSize=1")).meta?.unread ?? 0,
    enabled,
    refetchInterval: 30_000,
  });
}

export function AppLayout() {
  const { user, can, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const unread = useUnread(!!user);

  useEffect(() => {
    setOpen(false);
    window.scrollTo({ top: 0 });
  }, [pathname]);

  const main: Item[] = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: true },
    { to: "/profile", label: "My profile", icon: UserRound },
    { to: "/teams", label: "My teams", icon: Users },
    { to: "/my-tournaments", label: "My tournaments", icon: Swords },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/tryouts", label: "Tryouts", icon: Megaphone },
    { to: "/network", label: "Network", icon: NetworkIcon },
    { to: "/market/orders", label: "Marketplace", icon: Store },
    { to: "/notifications", label: "Notifications", icon: Bell },
    { to: "/settings", label: "Settings", icon: Cog },
    ...(can("academy:write") ? [{ to: "/academy-manage", label: "Academy articles", icon: BookOpen }] : []),
  ];
  const identity: Item[] = [
    { to: "/identity", label: "Identity card", icon: Fingerprint },
    { to: "/achievements", label: "Achievements", icon: Award },
    { to: "/trust", label: "Trust Passport", icon: ShieldCheck },
    { to: "/contracts", label: "Agreements", icon: FileSignature },
    { to: "/disputes", label: "Disputes", icon: Scale },
    { to: "/privacy", label: "Privacy", icon: Lock },
  ];
  const organizer: Item[] = [
    { to: "/organization", label: "Organization", icon: Building2 },
    ...(can("tournament:create") ? [{ to: "/organizer", label: "Run tournaments", icon: ClipboardList }] : []),
  ];
  const admin: Item[] = can("admin:access")
    ? [
        { to: "/admin", label: "Overview", icon: Gauge, end: true },
        ...(can("admin:users") ? [{ to: "/admin/users", label: "Users", icon: Users }] : []),
        ...(can("admin:orgs") ? [{ to: "/admin/organizations", label: "Verification", icon: Shield }] : []),
        ...(can("admin:tournaments") ? [{ to: "/admin/tournaments", label: "Tournaments", icon: Trophy }] : []),
        ...(can("mod:review") ? [{ to: "/admin/moderation", label: "Moderation", icon: Shield }] : []),
        { to: "/admin/platform", label: "Platform", icon: Cog },
        ...(can("admin:audit") ? [{ to: "/admin/audit-logs", label: "Audit logs", icon: ScrollText }] : []),
      ]
    : [];

  const group = (title: string, items: Item[]) =>
    items.length > 0 && (
      <div className="mt-6 first:mt-0">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{title}</p>
        <ul className="space-y-0.5">
          {items.map((i) => (
            <li key={i.to}>
              <NavLink
                to={i.to}
                end={i.end}
                className={({ isActive }) => cn("flex items-center gap-3 border-l-2 border-transparent px-3 py-2 text-sm text-muted transition-colors hover:bg-elevated hover:text-fg", isActive && "border-primary bg-gradient-to-r from-primary/20 to-transparent text-fg")}
              >
                <i.icon className="size-4.5" aria-hidden />
                <span className="flex-1">{i.label}</span>
                {i.to === "/notifications" && !!unread.data && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-white">{unread.data}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-4"><Link to="/" aria-label="EsportsGrid public site"><Logo /></Link></div>
      <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="App">
        {group("Play", main)}
        {group("Identity", identity)}
        {group("Organize", organizer)}
        {group("Administration", admin)}
        <div className="mt-6 px-3 text-xs text-faint">
          <Link to="/tournaments" className="hover:text-fg">Browse tournaments →</Link>
        </div>
      </nav>
      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 px-2 py-1">
          <Avatar name={user?.profile?.displayName ?? user?.username ?? "?"} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user?.profile?.displayName}</p>
            <p className="truncate text-xs text-muted">@{user?.username}</p>
          </div>
          <button
            className="rounded-md p-2 text-muted hover:bg-elevated hover:text-fg"
            aria-label="Log out"
            onClick={() => {
              logout();
              navigate("/");
            }}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-64">
      <Announcement />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block">{sidebar}</aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/85 px-4 backdrop-blur lg:hidden">
        <button className="rounded-md p-2 text-muted hover:bg-elevated" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu className="size-5" /></button>
        <Logo />
        <Link to="/notifications" className="relative rounded-md p-2 text-muted hover:bg-elevated" aria-label="Notifications">
          <Bell className="size-5" />
          {!!unread.data && <span className="absolute right-1 top-1 size-2 rounded-full bg-primary" />}
        </Link>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-surface shadow-2xl">
            <button className="absolute right-3 top-4 rounded-md p-1 text-muted hover:bg-elevated" onClick={() => setOpen(false)} aria-label="Close navigation"><X className="size-5" /></button>
            {sidebar}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10"><Outlet /></main>
    </div>
  );
}
