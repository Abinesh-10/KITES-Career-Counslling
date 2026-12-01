import { NotebookPen } from "lucide-react";
import { addNote, deleteNote, updateNote } from "@/app/actions/admin-notes";
import { ActionForm, EditPanel, Field, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/format";

export type Note = {
  id: string; body: string; created_at: string; updated_at: string;
  booking_id: string | null;
  /** shown on a student's page, to say which session a note belongs to */
  session?: string;
};

/** The counsellor's private notes. Only admin pages may render this. */
export function Notes({ notes, studentId, bookingId = "", label = "Add a note" }: {
  notes: Note[]; studentId: string; bookingId?: string; label?: string;
}) {
  return (
    // with nothing written yet, this stays a single line
    <div className={notes.length ? "rounded-sm border-l-4 border-gold bg-sand p-3" : "border-l-4 border-gold pl-3"}>
      {notes.length > 0 && (
        <p className="flex items-center gap-2 text-sm font-bold text-brand">
          <NotebookPen aria-hidden size={16} /> Notes ({notes.length})
          <span className="font-normal text-muted">· private to admins</span>
        </p>
      )}

      {notes.length > 0 && (
        <ul className="mt-2 space-y-2">
          {notes.map((note) => (
            <li key={note.id} className="rounded-sm bg-surface p-3 text-sm">
              <p className="whitespace-pre-wrap break-words">{note.body}</p>
              <p className="mt-1 text-xs text-muted">
                {formatDateTime(note.created_at)}
                {note.updated_at !== note.created_at && " · edited"}
                {note.session && ` · session: ${note.session}`}
              </p>
              <EditPanel className="mt-1" labelClassName="text-xs" label="Edit or delete">
                <div className="mt-2 space-y-3">
                  <ActionForm action={updateNote} className="space-y-2">
                    <input type="hidden" name="id" value={note.id} />
                    <Field name="body" label="Note" as="textarea" maxLength={4000} defaultValue={note.body} />
                    <SubmitButton className="btn btn-outline btn-sm">Save changes</SubmitButton>
                  </ActionForm>
                  <ActionForm action={deleteNote} confirm="Delete this note permanently?" className="space-y-2">
                    <input type="hidden" name="id" value={note.id} />
                    <SubmitButton className="btn btn-danger btn-sm">Delete note</SubmitButton>
                  </ActionForm>
                </div>
              </EditPanel>
            </li>
          ))}
        </ul>
      )}

      <EditPanel className={notes.length ? "mt-2" : ""} label={label}>
        <ActionForm action={addNote} className="mt-2 space-y-2">
          <input type="hidden" name="studentId" value={studentId} />
          <input type="hidden" name="bookingId" value={bookingId} />
          <Field name="body" label="What was discussed, and what to follow up" as="textarea" maxLength={4000} />
          <p className="hint">Private to admins. Record only what you need.</p>
          <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">Save note</SubmitButton>
        </ActionForm>
      </EditPanel>
    </div>
  );
}
