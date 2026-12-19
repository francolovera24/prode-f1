import { useState } from "react";
import { siteUrl } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { AuthCard, AuthForm } from "../react/auth";
import { mount } from "../react/layout";

function RecuperarPage() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  return (
    <AuthCard title="Recuperar contraseña" sub="Te mandamos un link para que elijas una contraseña nueva.">
      {done ? (
        <div className="alert alert-ok">Si {email.trim()} tiene una cuenta, en unos minutos te llega el link. Revisá también el spam.</div>
      ) : (
        <AuthForm
          busyLabel="Enviando…"
          submitLabel="Mandar link"
          onSubmit={async () => {
            if (!email.trim()) throw new AppError("Escribí tu mail.");
            const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: siteUrl("restablecer.html") });
            if (error) throw authError(error);
            setDone(true);
          }}
        >
          <label className="field">
            <span>Mail</span>
            <input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </AuthForm>
      )}
      <div className="links">
        <a href="login.html">Volver a ingresar</a>
      </div>
    </AuthCard>
  );
}

mount(<RecuperarPage />);
