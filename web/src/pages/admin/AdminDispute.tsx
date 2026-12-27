import { useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Card, Field, Select, Textarea } from "@/components/ui";
import { DisputeDetail } from "@/pages/app/Disputes";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";

/** Staff view of an assigned dispute: the shared conversation plus private notes and the decision form. */
export default function AdminDispute() {
  const { id } = useParams();
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("RESOLVED");
  const [res, setRes] = useState("");
  const inv = [["disputes"], ["moderation"]];
  const addNote = useAction(() => api.post(`/moderation/disputes/${id}/note`, { body: note.trim() }), { success: "Note saved", invalidate: inv, onSuccess: () => setNote("") });
  const resolve = useAction(() => api.post(`/moderation/disputes/${id}/resolve`, { outcome, resolution: res.trim() }), { success: "Decision recorded; both parties were notified", invalidate: inv });
  return (
    <div className="max-w-3xl">
      <DisputeDetail staff />
      <Card className="mt-8 space-y-3 p-5">
        <h2 className="font-semibold">Moderator tools</h2>
        <Field label="Private note (staff only)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Button variant="secondary" disabled={!note.trim()} loading={addNote.isPending} onClick={() => addNote.mutate(undefined)}>Save note</Button>
        <hr className="border-line" />
        <Field label="Decision"><Select value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="RESOLVED">Resolved: complaint upheld</option><option value="REJECTED">Rejected: complaint not upheld</option></Select></Field>
        <Field label="Explanation shown to both parties"><Textarea rows={4} value={res} onChange={(e) => setRes(e.target.value)} /></Field>
        <Button disabled={res.trim().length < 20} loading={resolve.isPending} onClick={() => resolve.mutate(undefined)}>Record decision</Button>
      </Card>
    </div>
  );
}
