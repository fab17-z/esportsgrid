import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Announcement } from "@/components/Announcement";
import { Logo } from "@/components/shared";
import { Button } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const links = [
  { to: "/tournaments", label: "Tournaments" },
  { to: "/players", label: "Players" },
  { to: "/organizations", label: "Organizations" },
  { to: "/recruitment", label: "Recruitment" },
  { to: "/market", label: "Marketplace" },
  { to: "/leaderboards", label: "Leaderboards" },
  { to: "/academy", label: "Academy" },
  { to: "/about", label: "About" },
];

export function PublicLayout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <Announcement />
      <header className="sticky top-0 z-40 border-b-2 border-primary bg-bg/95 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="EsportsGrid home"><Logo /></Link>
          <nav className="hidden items-center xl:flex" aria-label="Main">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => cn("border-b-2 border-transparent px-2.5 py-1 font-display text-base font-semibold uppercase tracking-wider text-muted transition-colors hover:text-fg", isActive && "border-primary text-fg")}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 xl:flex">
            {user ? (
              <Button asChild size="sm"><Link to="/dashboard">Dashboard</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm"><Link to="/login">Log in</Link></Button>
                <Button asChild size="sm"><Link to="/register">Create account</Link></Button>
              </>
            )}
          </div>
          <button className="rounded-md p-2 text-muted hover:bg-elevated hover:text-fg xl:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? "Close menu" : "Open menu"}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
        {open && (
          <div id="mobile-nav" className="border-t border-line bg-bg px-4 pb-4 pt-2 xl:hidden">
            <nav className="flex flex-col" aria-label="Mobile">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} className={({ isActive }) => cn("border-l-2 border-transparent px-3 py-3 font-display text-lg font-semibold uppercase tracking-wider text-muted", isActive && "border-primary bg-elevated text-fg")}>{l.label}</NavLink>
              ))}
            </nav>
            <div className="mt-3 flex gap-2">
              {user ? (
                <Button asChild className="flex-1"><Link to="/dashboard">Dashboard</Link></Button>
              ) : (
                <>
                  <Button asChild variant="secondary" className="flex-1"><Link to="/login">Log in</Link></Button>
                  <Button asChild className="flex-1"><Link to="/register">Sign up</Link></Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1"><Outlet /></main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-muted">Verified identities, teams and tournaments for Free Fire — built in Bangladesh, ready for the world.</p>
          </div>
          <div>
            <p className="font-display text-lg font-bold uppercase tracking-wider">Platform</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {links.slice(0, 4).map((l) => <li key={l.to}><Link className="hover:text-fg" to={l.to}>{l.label}</Link></li>)}
            </ul>
          </div>
          <div>
            <p className="font-display text-lg font-bold uppercase tracking-wider">Company</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><Link className="hover:text-fg" to="/about">About</Link></li>
              <li><Link className="hover:text-fg" to="/contact">Contact</Link></li>
              <li><Link className="hover:text-fg" to="/roadmap">Roadmap</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line py-4 text-center text-xs text-faint">© {new Date().getFullYear()} EsportsGrid. Times shown in Asia/Dhaka. Prizes in BDT (৳).</div>
      </footer>
    </div>
  );
}
