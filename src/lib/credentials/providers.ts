import { env } from "@/env";

interface OAuthProviderDefinition {
  displayName: string;
  docsUrl?: string;
  exposeOnConnections: boolean;
  kind: "oauth";
  signInOnly?: boolean;
}

interface ApiKeyProviderDefinition {
  displayName: string;
  docsUrl?: string;
  exposeOnConnections: boolean;
  getEnvFallback: () => null | string;
  kind: "api_key";
}

export type ProviderDefinition = ApiKeyProviderDefinition | OAuthProviderDefinition;

export const credentialProviders = {
  github: {
    displayName: "GitHub",
    exposeOnConnections: true,
    kind: "oauth",
    signInOnly: true,
  },
  openrouter: {
    displayName: "OpenRouter",
    docsUrl: "https://openrouter.ai/docs/api-reference/authentication",
    exposeOnConnections: true,
    getEnvFallback: () => {
      return env.OPENROUTER_API_KEY;
    },
    kind: "api_key",
  },
  tavily: {
    displayName: "Tavily",
    docsUrl: "https://docs.tavily.com/welcome",
    exposeOnConnections: true,
    getEnvFallback: () => {
      return env.TAVILY_API_KEY;
    },
    kind: "api_key",
  },
  tmdb: {
    displayName: "TMDB",
    docsUrl: "https://developer.themoviedb.org/docs/getting-started",
    exposeOnConnections: true,
    getEnvFallback: () => {
      return env.TMDB_READ_ACCESS_TOKEN;
    },
    kind: "api_key",
  },
} as const satisfies Record<string, ProviderDefinition>;

export type ProviderId = keyof typeof credentialProviders;

export type ApiKeyProviderId = {
  [K in ProviderId]: (typeof credentialProviders)[K]["kind"] extends "api_key" ? K : never;
}[ProviderId];

const isApiKeyProviderId = (id: ProviderId): id is ApiKeyProviderId => {
  return credentialProviders[id].kind === "api_key";
};

const collectApiKeyProviderIds = (): ApiKeyProviderId[] => {
  return (Object.keys(credentialProviders) as ProviderId[]).filter(isApiKeyProviderId);
};

export const apiKeyProviderIds = collectApiKeyProviderIds() as [
  ApiKeyProviderId,
  ...ApiKeyProviderId[],
];
