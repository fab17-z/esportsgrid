import type { ReactNode } from "react";
import { Card } from "@/components/ui";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="relative">
      <div className="stripes pointer-events-none absolute inset-x-0 top-0 h-80" aria-hidden />
      <div className="relative mx-auto flex min-h-[calc(100dvh-8rem)] max-w-md items-center px-4 py-10">
        <Card className="w-full border-t-4 border-t-primary p-6 sm:p-8">
          <h1 className="text-4xl font-extrabold">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-muted">{subtitle}</p>
          {children}
        </Card>
      </div>
    </div>
  );
}
