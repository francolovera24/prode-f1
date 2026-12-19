import { useMemo, useState } from "react";
import { clearSeasonCache, getSeason, loadSeason, rememberProfile, type Profile, type Team } from "../lib/data";
import { accentFor, accentOf, isDefending, palmaresHtml } from "../lib/marks";
import { AppError, must, sb } from "../lib/sb";
import { toast } from "../lib/ui";
import { Html, notifyIdentity, seasonHref } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Avatar, Crest, ErrorBox, Ident, PageHead } from "../react/ui";

const MAX_BYTES = 2 * 1024 * 1024;

function MiPerfilPage({ me }: { me: Profile }) {
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    const d = season ? await loadSeason(season) : null;
    notifyIdentity();
    return { d };
  });
  const [p, setP] = useState<Profile>({ ...me });
  const [displayName, setDisplayName] = useState(me.display_name);
  const [favoriteTeam, setFavoriteTeam] = useState(me.favorite_team ?? "");
  const [favoriteDriver, setFavoriteDriver] = useState(me.favorite_driver ?? "");
  const [tagline, setTagline] = useState(me.tagline ?? "");
  const [bio, setBio] = useState(me.bio ?? "");
  const [raceNumber, setRaceNumber] = useState(me.race_number == null ? "" : String(me.race_number));
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<unknown>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const squads: Team[] = data?.d?.teams ?? [];
  const teams = squads.map((t) => t.name);
  const drivers = data?.d?.drivers.map((x) => x.full_name) ?? [];

  const draft = useMemo((): Profile => {
    const team = favoriteTeam.trim() || null;
    return {
      ...p,
      display_name: displayName.trim() || p.display_name,
      favorite_team: team,
      favorite_driver: favoriteDriver.trim() || null,
      tagline: tagline.trim() || null,
      bio: bio.trim() || null,
      race_number: raceNumber.trim() === "" ? null : Number(raceNumber),
      chart_color: team === (p.favorite_team ?? null) ? accentOf(p.id) : accentFor({ favorite_team: team }, squads),
      avatar_url: previewUrl ?? p.avatar_url,
    };
  }, [p, displayName, favoriteTeam, favoriteDriver, tagline, bio, raceNumber, previewUrl, squads]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  const colour = draft.chart_color;
  const defending = isDefending(p.id);

  return (
    <>
      <PageHead
        eyebrow="Tu ficha"
        title="Mi perfil"
        subtitle="Así te ven los demás en la galería, la tabla y la gala!"
        actions={
          <a className="btn btn-sm" href={seasonHref(`participante.html?user=${p.id}`)}>
            Ver mi ficha pública
          </a>
        }
      />
      <div className="grid-2">
        <form
          className="panel"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            setMsg(null);
            setOk(false);
            try {
              if (!displayName.trim()) throw new AppError("Poné un nombre visible.");
              if (draft.race_number !== null && (!Number.isInteger(draft.race_number) || draft.race_number < 0 || draft.race_number > 999)) {
                throw new AppError("El número de competición tiene que ser un entero entre 0 y 999.");
              }
              setBusy(true);
              let avatarUrl = p.avatar_url;
              if (file) {
                const ext = (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
                const path = `${p.id}/avatar-${Date.now()}.${ext}`;
                const up = await sb.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
                if (up.error) throw new AppError(`No se pudo subir la foto: ${up.error.message}`);
                avatarUrl = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
              }
              const patch = {
                display_name: draft.display_name,
                favorite_team: draft.favorite_team,
                favorite_driver: draft.favorite_driver,
                tagline: draft.tagline,
                bio: draft.bio,
                race_number: draft.race_number,
                chart_color: draft.chart_color,
                avatar_url: avatarUrl,
              };
              must(await sb.from("profiles").update(patch).eq("id", p.id).select("id").single());
              const next = { ...p, ...patch };
              setP(next);
              rememberProfile(next);
              clearSeasonCache();
              setFile(null);
              setPreviewUrl(null);
              toast("Perfil guardado.");
              setOk(true);
            } catch (err) {
              setMsg(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-grid">
            <label className="field">
              <span>Nombre visible</span>
              <input type="text" name="display_name" maxLength={30} required value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
            <div className="field">
              <span>Foto</span>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Avatar p={draft} size={56} ring={colour} />
                <label className="btn btn-sm">
                  Elegir imagen
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      if (f && f.size > MAX_BYTES) {
                        setMsg(new Error("La imagen pesa más de 2 MB. Elegí una más liviana."));
                        return;
                      }
                      setFile(f);
                      if (previewUrl) URL.revokeObjectURL(previewUrl);
                      setPreviewUrl(f ? URL.createObjectURL(f) : null);
                    }}
                  />
                </label>
                {p.avatar_url ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      setP({ ...p, avatar_url: null });
                      setFile(null);
                      setPreviewUrl(null);
                    }}
                  >
                    Quitar
                  </button>
                ) : null}
              </div>
              <small>PNG, JPG, WEBP o GIF de hasta 2 MB.</small>
            </div>
            <div className="form-grid cols-2">
              <label className="field">
                <span>Escudería favorita</span>
                <input type="text" name="favorite_team" maxLength={60} list="teams" value={favoriteTeam} onChange={(e) => setFavoriteTeam(e.target.value)} />
              </label>
              <label className="field">
                <span>Piloto favorito</span>
                <input type="text" name="favorite_driver" maxLength={60} list="drivers" value={favoriteDriver} onChange={(e) => setFavoriteDriver(e.target.value)} />
              </label>
            </div>
            <datalist id="teams">
              {teams.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <datalist id="drivers">
              {drivers.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <label className="field">
              <span>Frase personal</span>
              <input type="text" name="tagline" maxLength={140} value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Este año sí, el campeonato es mío." />
            </label>
            <label className="field">
              <span>Biografía</span>
              <textarea name="bio" maxLength={800} value={bio} onChange={(e) => setBio(e.target.value)} />
            </label>
            <label className="field">
              <span>Número de competición</span>
              <input type="number" name="race_number" min={0} max={999} step={1} value={raceNumber} onChange={(e) => setRaceNumber(e.target.value)} />
            </label>
            <div className="identity-card">
              <span className="eyebrow">Identidad</span>
              <div className="identity-line">
                <Crest team={draft.favorite_team} />
                <span className="swatch" style={{ background: colour }} />
                <span>{draft.favorite_team || "Sin escudería favorita"}</span>
              </div>
              <p className="muted">El color sale de la escudería. Si la cambiás, se actualiza en toda la temporada.</p>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            {msg ? <ErrorBox error={msg} /> : null}
            {ok ? <div className="alert alert-ok">Perfil guardado.</div> : null}
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Guardando…" : "Guardar perfil"}
            </button>
          </div>
        </form>
        <div>
          <span className="eyebrow">Vista previa</span>
          <div style={{ maxWidth: 280, marginTop: 10 }}>
            <div className="person" style={{ ["--c" as string]: colour }}>
              <div className="bar" />
              {draft.race_number != null ? <span className="num">#{draft.race_number}</span> : null}
              <div className="body">
                <Avatar p={draft} size={84} ring={colour} />
                <h3>
                  {defending ? (
                    <Ident p={{ ...p, display_name: draft.display_name }} />
                  ) : (
                    <span className="ident">
                      <b className="who-name" style={{ color: colour }}>
                        {draft.display_name}
                      </b>
                    </span>
                  )}
                </h3>
                <span className="team">{draft.favorite_team ?? "Sin escudería favorita"}</span>
                {draft.tagline ? (
                  <span className="muted" style={{ fontSize: 12 }}>
                    “{draft.tagline}”
                  </span>
                ) : null}
              </div>
              <div className="foot">
                <span>
                  Posición <b>—</b>
                </span>
                <span>
                  Puntos <b>—</b>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <Html html={palmaresHtml(p.id)} as="div" />
    </>
  );
}

mount(
  <Boot active="mi-perfil" requireAuth>
    {(me) => (me ? <MiPerfilPage me={me} /> : null)}
  </Boot>,
);
