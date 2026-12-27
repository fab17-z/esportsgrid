import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button, Card, ErrorState, Modal, Field, Input, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { api, tokenStore } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage, useAction, useGet } from "@/lib/hooks";

type Prefs = { emailEnabled: boolean; mutedTypes: string[]; types: { type: string; label: string }[]; alwaysOn: string[] };

export default function Settings() {
  const [tab, setTab] = useState("security");
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" description="Your sign-in, notifications and personal data." />
      <Tabs tabs={[{ id: "security", label: "Security" }, { id: "notifications", label: "Notifications" }, { id: "data", label: "Your data" }]} value={tab} onChange={setTab} />
      <div className="mt-6 space-y-6">
        {tab === "security" && <Security />}
        {tab === "notifications" && <Notifications />}
        {tab === "data" && <YourData />}
      </div>
    </div>
  );
}

function Security() {
  const { refresh } = useAuth();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const swap = async (r: { data: { token: string } }) => { tokenStore.set(r.data.token); await refresh(); };
  const change = useAction(() => api.post<{ token: string }>("/auth/change-password", { currentPassword: cur, newPassword: next }), { success: "Password changed. Other devices were signed out.", onSuccess: async (r) => { await swap(r as never); setCur(""); setNext(""); } });
  const all = useAction(() => api.post<{ token: string }>("/auth/logout-all"), { success: "Signed out everywhere else", onSuccess: (r) => swap(r as never) });
  return (
    <>
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Change password</h2>
        <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="New password" hint="8+ characters, with a letter and a number"><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button loading={change.isPending} onClick={() => { setErr(null); if (!cur) return setErr("Enter your current password."); if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setErr("Use at least 8 characters with a letter and a number."); change.mutate(undefined); }}>Update password</Button>
      </Card>
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Sessions</h2>
        <p className="text-sm text-muted">Lost a device, or used a shared computer? End every other session. You'll stay signed in here.</p>
        <Button variant="secondary" loading={all.isPending} onClick={() => all.mutate(undefined)}>Sign out of all other devices</Button>
      </Card>
    </>
  );
}

function Notifications() {
  const q = useGet<Prefs>(["account", "prefs"], "/account/notification-preferences");
  const [local, setLocal] = useState<{ emailEnabled: boolean; muted: string[] } | null>(null);
  const save = useAction((v: { emailEnabled: boolean; mutedTypes: string[] }) => api.put("/account/notification-preferences", v), { success: "Preferences saved", invalidate: [["account", "prefs"]] });
  if (q.isLoading) return <Skeleton className="h-48" />;
  if (q.isError || !q.data) return <ErrorState message="Couldn't load preferences." onRetry={() => q.refetch()} />;
  const state = local ?? { emailEnabled: q.data.emailEnabled, muted: q.data.mutedTypes };
  const toggle = (t: string) => setLocal({ ...state, muted: state.muted.includes(t) ? state.muted.filter((x) => x !== t) : [...state.muted, t] });
  return (
    <Card className="space-y-4 p-5">
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={state.emailEnabled} onChange={(e) => setLocal({ ...state, emailEnabled: e.target.checked })} /><span>Email me about important updates<span className="block text-xs text-muted">Only works when the server has email configured. In-app notifications are unaffected.</span></span></label>
      <fieldset><legend className="text-sm font-medium">Show in-app notifications for</legend>
        <div className="mt-2 space-y-2">{q.data.types.map((t) => <label key={t.type} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!state.muted.includes(t.type)} onChange={() => toggle(t.type)} />{t.label}</label>)}</div>
        <p className="mt-3 text-xs text-muted">Disputes, agreements, warnings and report outcomes always arrive.</p>
      </fieldset>
      <Button loading={save.isPending} onClick={() => save.mutate({ emailEnabled: state.emailEnabled, mutedTypes: state.muted })}>Save preferences</Button>
    </Card>
  );
}

function YourData() {
  const nav = useNavigate();
  const { logout } = useAuth();
  const check = useGet<{ blockers: string[] }>(["account", "deletion"], "/account/deletion-check");
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [typed, setTyped] = useState("");
  const del = useAction(() => api.post("/account/delete", { password: pw, confirm: typed }), { success: "Your account was deleted", onSuccess: () => { logout(); nav("/"); } });
  async function download() {
    try {
      const r = await api.get<unknown>("/account/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = "esportsgrid-my-data.json"; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <>
      <Card className="space-y-3 p-5"><h2 className="font-semibold">Download your data</h2><p className="text-sm text-muted">A JSON file with your profile, game accounts, registrations, agreements, orders and notifications. It excludes your password.</p><Button variant="secondary" onClick={download}>Download my data</Button></Card>
      <Card className="space-y-3 border-danger/30 p-5">
        <h2 className="font-semibold text-danger">Delete account</h2>
        <p className="text-sm text-muted">Your profile, sign-in and game accounts are removed and your name is replaced with "Deleted user". Tournament results, agreements and moderation records stay, because other people rely on them.</p>
        {check.data?.blockers.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-warning">{check.data.blockers.map((b) => <li key={b}>{b}</li>)}</ul> : null}
        <Button variant="danger" disabled={!!check.data?.blockers.length} onClick={() => setOpen(true)}>Delete my account</Button>
      </Card>
      <Modal open={open} onOpenChange={setOpen} title="Delete your account?" description="This can't be undone.">
        <div className="space-y-4">
          <Field label="Password"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Type DELETE to confirm"><Input value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Keep my account</Button><Button variant="danger" loading={del.isPending} disabled={!pw || typed !== "DELETE"} onClick={() => del.mutate(undefined)}>Delete forever</Button></div>
        </div>
      </Modal>
    </>
  );
}
