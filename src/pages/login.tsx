import { useEffect, useState } from "react";
import { nextUrl } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { AuthCard, AuthForm } from "../react/auth";
import { mount } from "../react/layout";

function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useEffect(() => {
    void sb.auth.getSession().then(({ data }) => {
      if (data.session) location.replace(nextUrl());
    });
  }, []);
  return (
    <AuthCard title="Ingresar" sub="Entrá para cargar tus predicciones y seguir la tabla.">
      <AuthForm
        busyLabel="Ingresando…"
        submitLabel="Ingresar"
        onSubmit={async () => {
          if (!email.trim() || !password) throw new AppError("Completá el mail y la contraseña.");
          const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
          if (error) throw authError(error);
          location.replace(nextUrl());
        }}
      >
        <label className="field">
          <span>Mail</span>
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Contraseña</span>
          <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
      </AuthForm>
      <div className="links">
        <a href="recuperar.html">Me olvidé la contraseña</a>
        <span>
          ¿No tenés cuenta? <a href={`register.html${location.search}`}>Creá una</a>
        </span>
      </div>
    </AuthCard>
  );
}

mount(<LoginPage />);
