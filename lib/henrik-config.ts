export type HenrikApiKeyConfiguration = {
  configured: boolean;
};

function configuredKey(): string | null {
  return process.env.HENRIK_API_KEY?.trim() || null;
}

export function henrikApiKeyConfiguration(): HenrikApiKeyConfiguration {
  return { configured: configuredKey() !== null };
}

export function henrikConfigurationError(): string | null {
  if (configuredKey()) return null;
  return "HENRIK_API_KEY is not visible to this running service. Keep it on the original carried-web Dokploy application, then redeploy that application.";
}

export function requireHenrikApiKey(): string {
  const configured = configuredKey();
  if (configured) return configured;
  throw new Error(henrikConfigurationError()!);
}
