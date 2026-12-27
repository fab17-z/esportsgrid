import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { AuthShell } from "./AuthShell";
import { Button, FormInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";

const schema = z.object({ identifier: z.string().trim().min(1, "Enter your email or username"), password: z.string().min(1, "Enter your password") });
type Values = z.infer<typeof schema>;

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await login(v.identifier, v.password);
      navigate((location.state as { from?: string } | null)?.from ?? "/dashboard", { replace: true });
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    }
  });

  return (
    <AuthShell title="Welcome back" subtitle="Log in to manage your teams, registrations and matches.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{formError}</p>}
        <FormInput label="Email or username" autoComplete="username" error={formState.errors.identifier?.message} {...register("identifier")} />
        <FormInput label="Password" type="password" autoComplete="current-password" error={formState.errors.password?.message} {...register("password")} />
        <div className="flex justify-end"><Link to="/forgot-password" className="text-xs text-primary-hover hover:underline">Forgot password?</Link></div>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>Log in</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">New to EsportsGrid? <Link to="/register" className="text-primary-hover hover:underline">Create an account</Link></p>
    </AuthShell>
  );
}
