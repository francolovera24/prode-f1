# F1 PRODE

Prode anual de Fórmula 1. Antes de que arranque el campeonato, cada participante ordena a todos los pilotos y
constructores, reparte las victorias de la temporada y elige un X2 por categoría. Los resultados reales llegan solos
desde OpenF1 y la tabla del prode se recalcula después de cada Gran Premio.

Sitio multipágina en HTML + CSS + TypeScript (sin framework) sobre Supabase: Auth, Postgres con RLS, Storage y
Edge Functions.

## Publicar el sitio

```
npm install
npm run build      # chequeo de tipos (web + funciones) y genera dist/
```

Subí **la carpeta `dist/` entera** a cualquier hosting estático (Netlify Drop, Cloudflare Pages, Vercel, GitHub Pages).
Las páginas también abren con doble clic desde `dist/`, pero los links de los mails necesitan una URL pública.

`config.js` tiene la URL del proyecto y la clave **pública** (publishable/anon). Nunca pongas ahí la clave
`service_role` / secret.

En Supabase → **Authentication → URL Configuration**:
- **Site URL**: la URL donde publicaste el sitio.
- **Redirect URLs**: agregá `https://TU-SITIO/login.html*` y `https://TU-SITIO/restablecer.html*` (los usan el mail
  de confirmación y el de recuperar contraseña).

El servidor de mails gratuito de Supabase manda muy pocos mails por hora. Para un grupo grande configurá un SMTP
propio en **Authentication → Emails → SMTP Settings**.

## Administradores

Las cuentas cuyo mail termina en **`@admin.com`** son administradoras, **siempre que el mail esté confirmado**.
Dejá activada la confirmación de mail (**Authentication → Sign In / Providers → Email → Confirm email**): si la
desactivás, cualquiera podría registrarse con un `@admin.com` inventado y entrar al panel. Como `@admin.com` no es
un dominio tuyo, el mail de confirmación no le va a llegar a nadie: confirmá esas cuentas a mano desde
**Authentication → Users → (usuario) → Confirm email**.

El rol se recalcula solo cuando cambia el mail o su confirmación; ningún usuario lo puede tocar desde la web.

**Inscripciones:** no hay códigos de invitación. Cualquiera con cuenta arma su predicción en *Mis predicciones* y,
cuando está completa, la envía. Ahí queda **pendiente**: cualquier admin confirma o rechaza la participación (con
motivo) en *Panel → Participantes*. Hasta que la confirman, no se puede seguir editando. Solo los confirmados
aparecen en la galería y en los contadores públicos.

## Supabase (ya aplicado en el proyecto)

| Archivo | Qué es |
|---|---|
| `supabase/schema.sql` | Tablas, RLS, roles, helpers (`season_open`, `public_enrollments`), bucket `avatars` y seed de 2027. Se puede correr más de una vez. |
| `supabase/functions/prode` | Participante: `save-predictions` (abre el borrador) y `confirm-entry` (envía la predicción para que un admin confirme la participación) |
| `supabase/functions/admin` | Solo admin: temporada, reglamento, aceptar/rechazar inscripciones, participantes, grilla manual y correcciones |
| `supabase/functions/sync` | Sincronización con OpenF1 y recálculo de la tabla (admin o cron) |
| `supabase/functions/_shared/scoring.ts` | Puntaje y validaciones. Lo usan las funciones **y** la web, así que las reglas son las mismas en los dos lados |
| `supabase/cron.sql` | Plantilla del cron: cada 3 h viernes a domingo y una vez por día de lunes a jueves |

Para volver a desplegar desde cero:

```
npx supabase login
npx supabase db query --remote=TU-PROYECTO --file supabase/schema.sql --yes
npx supabase functions deploy prode admin sync --no-verify-jwt --remote=TU-PROYECTO --yes
npx supabase secrets set CRON_SECRET=un-texto-largo-al-azar --remote=TU-PROYECTO --yes
```

y corré `supabase/cron.sql` reemplazando `TU-PROYECTO` y `TU-SECRETO` (no lo guardes con el secreto adentro).
Las funciones se despliegan con `--no-verify-jwt` porque validan la sesión adentro (y el cron entra con el header
`x-cron-secret`).

## Reglas que hace cumplir el servidor

- Las predicciones solo se escriben por la función `prode`, que vuelve a validar todo: grilla completa, sin
  repetidos, victorias que suman exactamente el calendario, victorias de cada constructor iguales a las de sus
  pilotos (si está activado) y un X2 como máximo por categoría.
- El cierre es la fecha que fija el admin o la largada del primer GP, lo que pase antes, según el reloj del
  servidor. Después no se edita nada y las predicciones de todos se hacen públicas.
- Un plazo vencido no se puede extender ni reabrir desde el panel.
- Cada acción del panel, las inscripciones y las confirmaciones quedan en el registro de actividad.

**Puntaje por defecto** (configurable por temporada hasta que se bloquea el reglamento): posición exacta 3, a uno 1;
victorias exactas 5, a una 2 (solo si hubo victorias reales); X2 duplica la fila. Desempate: puntos, posiciones
exactas, victorias acertadas, menor error en posiciones, menor error en victorias; si persiste, posición compartida.

## Desarrollo

```
npm run dev        # http://localhost:8000 con recarga automática
npm run typecheck
```

Cada pantalla es `src/pages/<pagina>.ts`; los módulos compartidos están en `src/lib/` y los estilos en `src/css/`.
`build.mjs` genera un HTML por página en `dist/` con su bundle de JavaScript.
