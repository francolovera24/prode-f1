import { useState } from "react";
import { nextUrl, siteUrl } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { AuthCard, AuthForm } from "../react/auth";
import { mount } from "../react/layout";

function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  return (
    <AuthCard title="Crear cuenta" sub="Registrate, confirmá el mail y armá tu predicción. Al enviarla, un administrador confirma tu participación.">
      {done ? (
        <div className="alert alert-ok">
          <b>¡Revisá tu mail!</b>
          <br />
          Te mandamos un link de confirmación a {email.trim()}. Cuando lo abras, ingresá con tu contraseña. Si no llega, mirá en spam.
        </div>
      ) : (
        <AuthForm
          busyLabel="Creando…"
          submitLabel="Crear cuenta"
          onSubmit={async () => {
            if (!name.trim() || !email.trim()) throw new AppError("Completá tu nombre y tu mail.");
            if (password.length < 6) throw new AppError("La contraseña tiene que tener al menos 6 caracteres.");
            const dest = nextUrl() === "index.html" ? "mis-predicciones.html" : nextUrl();
            const { data, error } = await sb.auth.signUp({
              email: email.trim(),
              password,
              options: { data: { display_name: name.trim() }, emailRedirectTo: siteUrl(`login.html?next=${encodeURIComponent(dest)}`) },
            });
            if (error) throw authError(error);
            if (data.session) {
              location.replace("mis-predicciones.html");
              return;
            }
            if (data.user && !data.user.identities?.length) throw new AppError("Ya hay una cuenta con ese mail. Probá ingresar.");
            setDone(true);
          }}
        >
          <label className="field">
            <span>Nombre visible</span>
            <input type="text" name="name" maxLength={30} autoComplete="nickname" required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>Mail</span>
            <input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <input type="password" name="password" autoComplete="new-password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <small>Al menos 6 caracteres.</small>
          </label>
        </AuthForm>
      )}
      <div className="links">
        <span>
          ¿Ya tenés cuenta? <a href="login.html">Ingresá</a>
        </span>
      </div>
    </AuthCard>
  );
}

mount(<RegisterPage />);
