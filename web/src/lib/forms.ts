import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "./api";

/** Maps server-side Zod field errors (400 VALIDATION) back onto the matching form fields. Returns a general message otherwise. */
export function applyApiErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>): string {
  if (!(err instanceof ApiError)) return "Something went wrong. Please try again.";
  if (err.details) {
    for (const [field, msgs] of Object.entries(err.details)) {
      if (field && msgs[0]) setError(field as Path<T>, { type: "server", message: msgs[0] });
    }
  }
  return err.message;
}
