declare module '*/mock-oidc.mjs' {
  export function startOidc(opts: { port?: number; clientId?: string; redirectUri: string }): Promise<{
    issuer: string;
    sign: (
      claims: object,
      opts?: { exp?: string; aud?: string; iss?: string; typ?: string },
    ) => Promise<string>;
    setPhoto: (id: string, data: string | null) => void;
    close: () => Promise<void>;
  }>;
}
