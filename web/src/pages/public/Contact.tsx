import { useState } from "react";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";

export default function Contact() {
  const { user } = useAuth();
  const [f, setF] = useState({ name: user?.profile?.displayName ?? "", email: user?.email ?? "", subject: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (f.name.trim().length < 2) return setErr("Enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErr("Enter a valid email so we can reply.");
    if (f.subject.trim().length < 3) return setErr("Add a subject.");
    if (f.message.trim().length < 10) return setErr("Write at least 10 characters.");
    setBusy(true);
    try {
      await api.post("/contact", f);
      setDone(true);
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-xl px-4 py-14 sm:px-6">
      <h1 className="text-5xl font-extrabold">Contact</h1>
      <p className="mt-3 text-muted">Questions about a tournament, a result or your account? Include your username and the tournament name. For prize or result problems, open a dispute from your account for a faster response.</p>
      <Card className="mt-6 p-6">
        {done ? <p role="status" className="text-sm text-muted">Thanks. Your message was received. If it needs a reply, we'll use the email you gave.</p> : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Name"><Input value={f.name} onChange={set("name")} maxLength={80} /></Field><Field label="Email"><Input type="email" value={f.email} onChange={set("email")} /></Field></div>
            <Field label="Subject"><Input value={f.subject} onChange={set("subject")} maxLength={120} /></Field>
            <Field label="Message"><Textarea rows={6} value={f.message} onChange={set("message")} maxLength={4000} /></Field>
            <div aria-hidden className="absolute -left-[9999px]"><label>Leave empty<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label></div>
            {err && <p role="alert" className="text-sm text-danger">{err}</p>}
            <Button type="submit" loading={busy}>Send message</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
