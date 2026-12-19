import { useState } from "react";
import { AppError, authError, sb } from "../lib/sb";
import { AuthCard, AuthForm } from "../react/auth";
import { mount } from "../react/layout";
import { ErrorBox } from "../react/ui";

function RestablecerPage() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [done, setDone] = useState(false);
  const linkError = new URLSearchParams(location.hash.slice(1)).get("error_description");
  return (
    <AuthCard title="Nueva contraseña" sub="Elegí la contraseña con la que vas a ingresar de ahora en más.">
      {done ? (
        <div className="alert alert-ok">
          ¡Listo! Tu contraseña quedó cambiada. <a href="mis-predicciones.html">Ir a mis predicciones</a>
        </div>
      ) : (
        <>
          {linkError ? <ErrorBox error={new Error("El link venció o ya se usó. Pedí uno nuevo desde «Me olvidé la contraseña».")} /> : null}
          <AuthForm
            busyLabel="Guardando…"
            submitLabel="Guardar contraseña"
            onSubmit={async () => {
              if (password.length < 6) throw new AppError("La contraseña tiene que tener al menos 6 caracteres.");
              if (password !== again) throw new AppError("Las contraseñas no coinciden.");
              const { data } = await sb.auth.getSession();
              if (!data.session) throw new AppError("El link venció o ya se usó. Pedí uno nuevo desde «Me olvidé la contraseña».");
              const { error } = await sb.auth.updateUser({ password });
              if (error) throw authError(error);
              setDone(true);
            }}
          >
            <label className="field">
              <span>Contraseña nueva</span>
              <input type="password" name="password" autoComplete="new-password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="field">
              <span>Repetila</span>
              <input type="password" name="again" autoComplete="new-password" minLength={6} required value={again} onChange={(e) => setAgain(e.target.value)} />
            </label>
          </AuthForm>
        </>
      )}
      <div className="links">
        <a href="login.html">Volver a ingresar</a>
      </div>
    </AuthCard>
  );
}

mount(<RestablecerPage />);
