// Ambient type declarations for VS Code's built-in TypeScript server when editing
// Supabase Deno Edge Functions without the Deno VS Code extension installed.
// Ignored at runtime by Supabase Edge Runtime (Deno).

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

declare module 'https://deno.land/*' {
  export function serve(handler: (req: Request) => Response | Promise<Response>): void;
}

declare module 'https://esm.sh/*' {
  export const createClient: any;
}
