import { useEffect, useRef, useState } from "react";
import { ErrorBox } from "./ui";

/** Monta una pantalla que todavía pinta y cablea el DOM, dentro del layout de React. */
export function DomPage({ run }: { run: (main: HTMLElement) => Promise<void> }) {
  const ref = useRef<HTMLDivElement>(null);
  const runRef = useRef(run);
  runRef.current = run;
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const main = ref.current;
    if (!main) return;
    let live = true;
    void runRef.current(main).catch((e) => {
      console.error(e);
      if (live) setError(e);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      {error ? <ErrorBox error={error} /> : null}
      <div ref={ref} />
    </>
  );
}
