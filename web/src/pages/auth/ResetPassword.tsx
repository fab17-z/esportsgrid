import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuthShell } from "./AuthShell";
import { Button, FormInput } from "@/components/ui";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/hooks";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setErr("Use at least 8 characters with a letter and a number.");
    setBusy(true);
    try {
      await api.post("/auth/reset-password", { token, newPassword: pw });
      setDone(true);
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }
  if (!token) return <AuthShell title="Reset link missing" subtitle="Open the link from your email, or request a new one."><Button asChild className="w-full"><Link to="/forgot-password">Request a new link</Link></Button></AuthShell>;
  return (
    <AuthShell title="Choose a new password" subtitle="You'll be signed out of every device.">
      {done ? (
        <div className="space-y-4"><p role="status" className="text-sm text-muted">Password updated.</p><Button asChild className="w-full"><Link to="/login">Log in</Link></Button></div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormInput label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="8+ characters, with a letter and a number" error={err ?? undefined} />
          <Button type="submit" className="w-full" loading={busy}>Update password</Button>
        </form>
      )}
    </AuthShell>
  );
}
