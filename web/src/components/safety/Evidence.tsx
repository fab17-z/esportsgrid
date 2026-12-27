import { useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { errorMessage } from "@/lib/hooks";
import { openProtectedFile, uploadFile } from "@/lib/api";

/** Picks one file, uploads it, and reports the uploaded id. */
export function FilePicker({ onUploaded, label = "Attach a file" }: { onUploaded: (f: { id: string; name: string }) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return void toast.error("Files can be up to 5 MB.");
    setBusy(true);
    try {
      const r = await uploadFile(f);
      onUploaded({ id: r.id, name: f.name });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={pick} aria-label={label} />
      <Button type="button" variant="secondary" size="sm" loading={busy} onClick={() => ref.current?.click()}><Paperclip className="size-4" aria-hidden /> {label}</Button>
    </>
  );
}

export function FileLink({ id, name }: { id: string; name?: string | null }) {
  return <button type="button" className="text-primary-hover hover:underline" onClick={() => openProtectedFile(id).catch((e) => toast.error(errorMessage(e)))}>{name ?? "View file"}</button>;
}
