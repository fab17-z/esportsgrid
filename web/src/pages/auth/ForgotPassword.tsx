import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthShell } from "./AuthShell";
import { Button, FormInput } from "@/components/ui";
import { api } from "@/lib/api";
import { errorMessage, useGet } from "@/lib/hooks";

export default function ForgotPassword() {
  const cfg = useGet<{ passwordResetEmail: boolean }>(["auth", "config"], "/auth/config");
  const contact = import.meta.env.VITE_CONTACT_EMAIL as string | undefined;
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr("Enter the email you registered with.");
    setBusy(true);
    try {
      await api.post("/auth/forgot-password", { email });
      setDone(true);
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }

  if (cfg.data && !cfg.data.passwordResetEmail) {
    return (
      <AuthShell title="Account recovery" subtitle="Email reset isn't set up on this server.">
        <p className="text-sm leading-relaxed text-muted">This deployment has no email service configured, so reset links can't be sent. A platform administrator can help you regain access.</p>
        {contact && <Button asChild variant="secondary" className="mt-5 w-full"><a href={`mailto:${contact}?subject=Account%20recovery`}>Email support</a></Button>}
        <p className="mt-6 text-center text-sm text-muted"><Link to="/login" className="text-primary-hover hover:underline">Back to log in</Link></p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Reset your password" subtitle="We'll email you a link that works for one hour.">
      {done ? (
        <p role="status" className="text-sm leading-relaxed text-muted">If an account exists for <b>{email}</b>, a reset link is on its way. Check your spam folder too.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormInput label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={err ?? undefined} />
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-muted"><Link to="/login" className="text-primary-hover hover:underline">Back to log in</Link></p>
    </AuthShell>
  );
}
