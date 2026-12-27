import * as Dialog from "@radix-ui/react-dialog";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, Inbox, Loader2, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cloneElement, forwardRef, isValidElement, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn, initials } from "@/lib/utils";

/* ------------------------------- Button ------------------------------- */

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-display font-bold uppercase tracking-wider transition-colors disabled:pointer-events-none disabled:opacity-50 select-none whitespace-nowrap",
  {
    variants: {
      variant: {
        primary: "cut bg-primary text-white hover:bg-primary-deep",
        secondary: "bg-elevated text-fg border border-line-strong hover:bg-line",
        ghost: "text-muted hover:text-fg hover:bg-elevated",
        danger: "bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20",
      },
      size: { sm: "h-8 px-3.5 text-[15px]", md: "h-10 px-5 text-base", lg: "h-12 px-7 text-lg" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button> & { loading?: boolean; asChild?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, asChild, children, disabled, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp ref={ref} className={cn(button({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {asChild ? children : (<>{loading && <Loader2 className="size-4 animate-spin" aria-hidden />}{children}</>)}
    </Comp>
  );
});
Button.displayName = "Button";

/* -------------------------------- Card -------------------------------- */

export const Card = ({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("rounded-card border border-line bg-card", className)} {...p}>{children}</div>
);

export const Badge = ({ tone = "neutral", className, children }: { tone?: "neutral" | "blue" | "silver" | "green" | "amber" | "red"; className?: string; children: ReactNode }) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
      {
        neutral: "border-line-strong text-muted bg-elevated",
        blue: "border-primary/30 text-primary-hover bg-primary/10",
        silver: "border-silver/30 text-silver bg-silver/10",
        green: "border-success/30 text-success bg-success/10",
        amber: "border-warning/30 text-warning bg-warning/10",
        red: "border-danger/30 text-danger bg-danger/10",
      }[tone],
      className,
    )}
  >
    {children}
  </span>
);

export const statusTone = (s: string) =>
  (({ LIVE: "red", REGISTRATION_OPEN: "green", REGISTRATION_CLOSED: "amber", COMPLETED: "neutral", CANCELLED: "neutral", DRAFT: "silver", APPROVED: "green", PENDING: "amber", REJECTED: "red", VERIFIED: "green", UNVERIFIED: "neutral", SUBMITTED: "amber", ACTIVE: "green", SUSPENDED: "red", OPEN: "green", CLOSED: "neutral", RESOLVED: "green", UNDER_REVIEW: "blue", APPEALED: "amber", ACCEPTED: "green", DECLINED: "red", EXPIRED: "neutral", SENT: "blue", PAID: "green", UNPAID: "amber", DELIVERED: "green", COMPLETED_ORDER: "green", PROCESSING: "blue", REFUNDED: "neutral", REQUESTED: "amber", SELECTED: "green", SHORTLISTED: "blue", APPLIED: "amber", WITHDRAWN: "neutral", DISMISSED: "neutral", FAILED: "red" }) as const)[s as "LIVE"] ?? "neutral";

/* --------------------------------- Form -------------------------------- */

const fieldBase =
  "w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-faint transition-colors hover:border-faint focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary aria-[invalid=true]:border-danger disabled:opacity-60";

export function Field({ label, error, hint, children, htmlFor }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  const auto = useId();
  // Connect the label to its control automatically when the caller didn't: a single Input/Textarea/Select child gets an id.
  let id = htmlFor;
  let control = children;
  if (!htmlFor && isValidElement<{ id?: string; "aria-describedby"?: string }>(children)) {
    id = children.props.id ?? auto;
    control = cloneElement(children, { id, "aria-describedby": error ? `${id}-err` : hint ? `${id}-hint` : undefined });
  }
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-fg">{label}</label>
      {control}
      {hint && !error && <p id={id ? `${id}-hint` : undefined} className="text-xs text-faint">{hint}</p>}
      {error && <p id={id ? `${id}-err` : undefined} role="alert" className="flex items-center gap-1 text-xs text-danger"><AlertCircle className="size-3.5" aria-hidden />{error}</p>}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ className, invalid, ...p }, ref) => (
  <input ref={ref} aria-invalid={invalid} className={cn(fieldBase, "h-10", className)} {...p} />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(({ className, invalid, ...p }, ref) => (
  <textarea ref={ref} aria-invalid={invalid} className={cn(fieldBase, "min-h-24 py-2", className)} {...p} />
));
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(({ className, invalid, children, ...p }, ref) => (
  <select ref={ref} aria-invalid={invalid} className={cn(fieldBase, "h-10 appearance-none bg-no-repeat pr-8", className)} {...p}>{children}</select>
));
Select.displayName = "Select";

/** Field wrapper wired to react-hook-form's register + errors. */
export function FormInput({ label, error, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = useId();
  return (
    <Field label={label} error={error} hint={hint} htmlFor={id}>
      <Input id={id} invalid={!!error} {...p} />
    </Field>
  );
}

/* ----------------------------- States / misc ----------------------------- */

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn("size-5 animate-spin text-muted", className)} aria-label="Loading" />;

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-lg bg-elevated", className)} />;

export const CardSkeletons = ({ count = 6 }: { count?: number }) => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-44" />)}
  </div>
);

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-line-strong px-6 py-14 text-center">
      <div className="mb-3 text-faint">{icon ?? <Inbox className="size-8" aria-hidden />}</div>
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-card border border-danger/30 bg-danger/5 px-6 py-10 text-center">
      <AlertCircle className="mb-2 size-7 text-danger" aria-hidden />
      <p className="text-sm text-fg">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export const Avatar = ({ name, className }: { name: string; className?: string }) => (
  <span className={cn("inline-flex size-9 shrink-0 items-center justify-center cut rounded-md border-b-2 border-primary bg-elevated font-display text-sm font-bold text-fg", className)} aria-hidden>
    {initials(name)}
  </span>
);

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-4xl font-extrabold">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center justify-between" aria-label="Pagination">
      <p className="text-sm text-muted">Page {page} of {pages} · {total} total</p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </nav>
  );
}

export const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => (
  <Card className="border-t-2 border-t-primary p-4">
    <p className="text-xs uppercase tracking-wide text-faint">{label}</p>
    <p className="mt-1 font-display text-4xl font-bold tabular-nums">{value}</p>
    {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
  </Card>
);

/* ---------------------------------- Modal --------------------------------- */

export function Modal({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </Dialog.Overlay>
            <Dialog.Content asChild aria-describedby={description ? undefined : undefined}>
              <motion.div
                className={cn("fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card border border-line-strong bg-card p-6 shadow-2xl", wide ? "max-w-2xl" : "max-w-md")}
                initial={{ opacity: 0, scale: 0.97, y: -46 }}
                animate={{ opacity: 1, scale: 1, y: "-50%" }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.16 }}
              >
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
                    {description ? <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
                  </div>
                  <Dialog.Close className="rounded-md p-1 text-muted hover:bg-elevated hover:text-fg" aria-label="Close"><X className="size-5" /></Dialog.Close>
                </div>
                {children}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = "Confirm", danger, loading, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; confirmLabel?: string; danger?: boolean; loading?: boolean; onConfirm: () => void }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export const Tabs = ({ tabs, value, onChange }: { tabs: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) => (
  <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
    {tabs.map((t) => (
      <button
        key={t.id}
        role="tab"
        aria-selected={value === t.id}
        onClick={() => onChange(t.id)}
        className={cn("-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 font-display text-base font-bold uppercase tracking-wider transition-colors", value === t.id ? "border-primary text-fg" : "border-transparent text-muted hover:text-fg")}
      >
        {t.label}
      </button>
    ))}
  </div>
);

export const Table = ({ children }: { children: ReactNode }) => (
  <div className="overflow-x-auto rounded-card border border-line">
    <table className="w-full min-w-max text-left text-sm">{children}</table>
  </div>
);
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th className={cn("border-b border-line bg-surface px-4 py-3 text-xs font-semibold uppercase tracking-wider text-faint", className)}>{children}</th>
);
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <td className={cn("border-b border-line/60 px-4 py-3 align-middle", className)}>{children}</td>
);
