// Tipos mínimos de Deno para chequear las Edge Functions con tsc (npm run typecheck).
declare namespace Deno {
  const env: { get(key: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): void;
}
