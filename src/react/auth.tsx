import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { configured } from "../lib/sb";
import { keepSeason } from "./html";
import { Brand } from "./layout";
import { ErrorBox } from "./ui";

export function AuthCard({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  useEffect(() => {
    keepSeason();
  });
  return (
    <main className="auth-wrap carbon-grid">
      <div className="auth-card">
        <Brand />
        <h1>{title}</h1>
        <p className="sub">{sub}</p>
        {configured ? children : <ErrorBox error={new Error("Falta configurar Supabase en assets/config.js.")} />}
      </div>
    </main>
  );
}

export function AuthForm({
  busyLabel,
  submitLabel,
  onSubmit,
  children,
}: {
  busyLabel: string;
  submitLabel: string;
  onSubmit: () => Promise<void>;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onSubmit();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      {children}
      {error ? <ErrorBox error={error} /> : null}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
        {busy ? busyLabel : submitLabel}
      </button>
    </form>
  );
}
