import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { AuthShell } from "./AuthShell";
import { Button, FormInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { applyApiErrors } from "@/lib/forms";

const schema = z.object({
  displayName: z.string().trim().min(2, "At least 2 characters").max(80),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, "3-24 characters: letters, numbers, underscore"),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "At least 8 characters").regex(/[A-Za-z]/, "Must contain a letter").regex(/\d/, "Must contain a number"),
});
type Values = z.infer<typeof schema>;

export default function Register() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState, setError } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await signUp(v);
      toast.success("Welcome to EsportsGrid!");
      navigate("/dashboard", { replace: true });
    } catch (e) {
      setFormError(applyApiErrors(e, setError));
    }
  });
  const e = formState.errors;

  return (
    <AuthShell title="Create your account" subtitle="Build your esports identity — it takes under a minute.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{formError}</p>}
        <FormInput label="Display name" autoComplete="name" error={e.displayName?.message} {...register("displayName")} />
        <FormInput label="Username" autoComplete="username" hint="Your public handle, e.g. rajshahi_rush" error={e.username?.message} {...register("username")} />
        <FormInput label="Email" type="email" autoComplete="email" error={e.email?.message} {...register("email")} />
        <FormInput label="Password" type="password" autoComplete="new-password" hint="8+ characters with a letter and a number" error={e.password?.message} {...register("password")} />
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>Create account</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">Already registered? <Link to="/login" className="text-primary-hover hover:underline">Log in</Link></p>
    </AuthShell>
  );
}
