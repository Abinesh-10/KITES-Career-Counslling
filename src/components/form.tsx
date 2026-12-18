"use client";

import { CircleCheck, LoaderCircle, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useActionState, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/forms";
import { tooLarge } from "@/lib/resources";

const FormState = createContext<ActionState>({});
/** the latest result of the surrounding form, for pieces that react to a successful send */
export const useFormResult = () => useContext(FormState);
/** set inside an EditPanel, so a form can close it after saving */
const ClosePanel = createContext<((message: string) => void) | null>(null);

/**
 * A "show the form" link that closes itself once the form inside saves, leaving
 * the confirmation beside the link. It stays open if saving fails.
 */
export function EditPanel({ label, className = "", labelClassName = "text-sm", children }: {
  label: string; className?: string; labelClassName?: string; children: React.ReactNode;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const [saved, setSaved] = useState("");
  const close = useCallback((message: string) => {
    const panel = details.current;
    if (!panel) return;
    panel.open = false;
    setSaved(message);
    // the button just pressed is now hidden, so return to the link
    const summary = panel.querySelector("summary");
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <details ref={details} className={className} onToggle={(e) => { if (e.currentTarget.open) setSaved(""); }}>
      <summary className={`py-1 ${labelClassName}`}>
        <span className="text-link">{label}</span>
        <span role="status" className="ml-3 font-bold text-brand">{saved && `✓ ${saved}`}</span>
      </summary>
      <ClosePanel.Provider value={close}>{children}</ClosePanel.Provider>
    </details>
  );
}

type Action = (state: ActionState, data: FormData) => Promise<ActionState>;

/** A confirmation that floats at the bottom of the screen, then goes by itself. */
function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    // longer messages, such as ones with a next step, stay up longer
    const timer = window.setTimeout(onClose, Math.min(12_000, 3_500 + message.length * 45));
    return () => window.clearTimeout(timer);
  }, [held, message, onClose]);

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
      <div
        role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
        className="toast-in pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-md border border-lagoon/40 bg-wash px-4 py-3 text-sm font-medium text-brand shadow-lg"
      >
        <CircleCheck aria-hidden size={18} className="mt-0.5 shrink-0 text-lagoon" />
        <p className="min-w-0 flex-1 break-words leading-6">{message}</p>
        <button type="button" onClick={onClose} aria-label="Dismiss" className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-sm hover:bg-white/70">
          <X aria-hidden size={16} />
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function ActionForm({
  action, children, className = "space-y-5", confirm,
}: { action: Action; children: React.ReactNode; className?: string; confirm?: string }) {
  const [state, formAction] = useActionState(action, {});
  const closePanel = useContext(ClosePanel);
  const floating = usePathname().startsWith("/admin");
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  // each submission returns a new state, so this runs once per save
  useEffect(() => {
    if (!state.ok) return;
    if (closePanel) closePanel(state.message ?? "Saved.");
    else if (floating && state.message) setToast({ id: Date.now(), message: state.message });
  }, [state, closePanel, floating]);
  return (
    <form
      action={formAction}
      className={className}
      noValidate
      onSubmit={(e) => {
        // an oversized file would crash the request before the server could answer
        const oversized = [...e.currentTarget.querySelectorAll<HTMLInputElement>("input[data-max-bytes]")]
          .find((input) => (input.files?.[0]?.size ?? 0) > Number(input.dataset.maxBytes));
        if (oversized) {
          e.preventDefault();
          oversized.focus();
        } else if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      <FormState.Provider value={state}>
        {state.message && !(state.ok && (closePanel || floating)) && (
          <p
            role={state.ok ? "status" : "alert"}
            className={`w-full rounded-sm border px-3 py-2.5 text-sm font-medium ${
              state.ok ? "border-lagoon/40 bg-wash text-brand" : "border-danger/30 bg-danger-wash text-danger"
            }`}
          >
            {state.message}
          </p>
        )}
        {children}
      </FormState.Provider>
      {toast && <Toast key={toast.id} message={toast.message} onClose={() => setToast(null)} />}
    </form>
  );
}

type FieldProps = {
  name: string;
  label: string;
  hint?: string;
  defaultValue?: string | number;
  as?: "input" | "textarea" | "select";
  children?: React.ReactNode;
  /** for file inputs: larger files are reported as soon as they are chosen */
  maxBytes?: number;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue" | "name" | "children">;

export function Field({ name, label, hint, defaultValue, as = "input", children, className = "", maxBytes, ...props }: FieldProps) {
  const state = useContext(FormState);
  const id = useId();
  const [sizeError, setSizeError] = useState("");
  const error = sizeError || state.errors?.[name];
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  const initial = state.values?.[name] ?? defaultValue;
  const common = {
    id, name, className: "input",
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  };

  return (
    <div className={`field ${className}`}>
      <label htmlFor={id} className="label">{label}</label>
      {as === "textarea" ? (
        <textarea {...common} rows={4} defaultValue={initial} required={props.required} maxLength={props.maxLength} placeholder={props.placeholder} />
      ) : as === "select" ? (
        // keyed so the echoed value survives React's form reset
        <select {...common} key={String(initial)} defaultValue={initial} required={props.required} disabled={props.disabled}>
          {children}
        </select>
      ) : (
        <input
          {...props} {...common} defaultValue={initial} data-max-bytes={maxBytes}
          onChange={maxBytes ? (e) => {
            const file = e.target.files?.[0];
            setSizeError(file ? tooLarge(file.size, maxBytes, file.type.startsWith("image/") ? "image" : "file") : "");
            props.onChange?.(e);
          } : props.onChange}
        />
      )}
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="field-error">{error}</p>}
    </div>
  );
}

export function Checkbox({ name, label, defaultChecked }: { name: string; label: React.ReactNode; defaultChecked?: boolean }) {
  const state = useContext(FormState);
  const checked = state.values ? state.values[name] === "on" : defaultChecked;
  const error = state.errors?.[name];
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 items-start gap-3 py-2.5 text-sm font-medium leading-6">
        <input
          key={String(checked)} type="checkbox" name={name} defaultChecked={checked}
          aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined}
          className="mt-0.5 size-5 shrink-0 accent-lagoon"
        />
        <span>{label}</span>
      </label>
      {error && <p id={id} className="field-error">{error}</p>}
    </div>
  );
}

export function SubmitButton({
  children, className = "btn btn-primary", pendingLabel = "Please wait…", disabled = false,
}: { children: React.ReactNode; className?: string; pendingLabel?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-busy={pending}>
      {pending && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
      {pending ? pendingLabel : children}
    </button>
  );
}
