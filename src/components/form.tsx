"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button, type ButtonVariant } from "@/components/ui";
import type { FormAction, FormState } from "@/types";

const FormContext = createContext<{ state: FormState; pending: boolean }>({ state: {}, pending: false });

/**
 * Formulario conectado a una Server Action. Funciona aunque el JavaScript no haya
 * cargado, y si hay errores conserva lo que la persona ya escribió.
 */
export function ActionForm({
  action,
  children,
  className = "flex flex-col gap-4",
  resetOnSuccess = false,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && resetOnSuccess) form.current?.reset();
    if (state.errors) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state, resetOnSuccess]);

  return (
    <FormContext.Provider value={{ state, pending }}>
      <form
        ref={form}
        action={dispatch}
        className={className}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const data = new FormData(event.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        {children}
        <p
          role="status"
          className={state.message ? `text-sm font-semibold ${state.ok ? "text-cesped" : "text-aviso"}` : "sr-only"}
        >
          {state.message}
        </p>
      </form>
    </FormContext.Provider>
  );
}

export function SubmitButton({
  children,
  pendingText = "Un momento…",
  ...props
}: ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useContext(FormContext);
  return (
    <Button type="submit" disabled={pending} {...props}>
      {pending ? pendingText : children}
    </Button>
  );
}

type FieldProps = { label: string; name: string; hint?: ReactNode; className?: string };

function FieldShell({
  label,
  name,
  hint,
  className = "",
  children,
}: FieldProps & { children: (props: { id: string; name: string; "aria-invalid": boolean; "aria-describedby": string }) => ReactNode }) {
  const { state } = useContext(FormContext);
  const id = useId();
  const error = state.errors?.[name];
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      {children({ id, name, "aria-invalid": Boolean(error), "aria-describedby": `${id}-nota` })}
      <p id={`${id}-nota`} className={`text-sm empty:hidden ${error ? "font-semibold text-aviso" : "text-polvo"}`}>
        {error ?? hint}
      </p>
    </div>
  );
}

export function Field({ label, name, hint, className, ...props }: FieldProps & ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);
  const password = props.type === "password";
  return (
    <FieldShell {...{ label, name, hint, className }}>
      {(attrs) => password ? (
        <div className="relative">
          <input {...props} {...attrs} type={visible ? "text" : "password"} className="campo pr-12!" spellCheck={false} autoCapitalize="none" />
          <button className="absolute top-0 right-0 flex h-full w-12 items-center justify-center text-polvo hover:text-white" type="button"
            aria-label={`${visible ? "Ocultar" : "Mostrar"} ${label.toLowerCase()}`} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
      ) : <input {...props} {...attrs} className="campo" />}
    </FieldShell>
  );
}

export function TextArea({ label, name, hint, className, ...props }: FieldProps & ComponentProps<"textarea">) {
  return (
    <FieldShell {...{ label, name, hint, className }}>
      {(attrs) => <textarea rows={4} {...props} {...attrs} className="campo" />}
    </FieldShell>
  );
}

export function Select({ label, name, hint, className, ...props }: FieldProps & ComponentProps<"select">) {
  return (
    <FieldShell {...{ label, name, hint, className }}>
      {(attrs) => <select {...props} {...attrs} className="campo" />}
    </FieldShell>
  );
}

export function Checkbox({ label, ...props }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
      <input type="checkbox" {...props} className="size-5 accent-numero" />
      {label}
    </label>
  );
}

/** Botón que pide confirmación en un modal antes de correr la acción. */
export function ConfirmAction({
  action,
  trigger,
  title,
  confirm,
  variant = "secondary",
  children,
}: {
  action: FormAction;
  trigger: string;
  title: string;
  confirm: string;
  variant?: ButtonVariant;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" small variant={variant} onClick={() => setOpen(true)}>{trigger}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <ActionForm action={action}>
          {children}
          <ConfirmButton variant={variant}>{confirm}</ConfirmButton>
        </ActionForm>
      </Modal>
    </>
  );
}

function ConfirmButton({ variant, children }: { variant: ButtonVariant; children: ReactNode }) {
  const { state } = useContext(FormContext);
  if (state.ok) return null;
  return <SubmitButton variant={variant}>{children}</SubmitButton>;
}
