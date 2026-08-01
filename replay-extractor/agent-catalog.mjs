import catalog from "./agent-catalog.json" with { type: "json" };

export const agentCatalogSource = Object.freeze({
  generatedAt: catalog.generatedAt,
  source: catalog.source,
});

export const agentCatalog = Object.freeze(
  catalog.agents.map((agent) => Object.freeze({
    ...agent,
    abilities: Object.freeze([...agent.abilities]),
  })),
);

const primaryIdentifiers = new Map();
const abilityIdentifiers = new Map();

for (const agent of agentCatalog) {
  registerPrimary(agent.uuid, agent, "uuid");
  registerPrimary(agent.developerName, agent, "developerName");
  registerPrimary(agent.displayName, agent, "displayName");

  for (const ability of agent.abilities) {
    const key = normalizedAgentKey(ability);
    if (!key) continue;
    if (!abilityIdentifiers.has(key)) {
      abilityIdentifiers.set(key, { agent, matchedBy: "ability" });
    } else if (abilityIdentifiers.get(key)?.agent !== agent) {
      abilityIdentifiers.set(key, null);
    }
  }
}

export function resolveAgentReference(value, { allowAbilityAlias = true } = {}) {
  for (const key of candidateKeys(value)) {
    const primary = primaryIdentifiers.get(key);
    if (primary) return primary;
  }
  if (allowAbilityAlias) {
    for (const key of candidateKeys(value)) {
      const ability = abilityIdentifiers.get(key);
      if (ability) return ability;
    }
  }
  return null;
}

export function resolveAgentDisplayName(value, options) {
  return resolveAgentReference(value, options)?.agent.displayName || null;
}

function registerPrimary(value, agent, matchedBy) {
  const key = normalizedAgentKey(value);
  if (key && !primaryIdentifiers.has(key)) primaryIdentifiers.set(key, { agent, matchedBy });
}

function candidateKeys(value) {
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];

  const candidates = [trimmed];
  const characterPath = trimmed.match(/(?:^|\/)Characters\/([^/.]+)/i);
  if (characterPath?.[1]) candidates.push(characterPath[1]);

  const finalSegment = trimmed.split(/[/.]/).filter(Boolean).at(-1);
  if (finalSegment) candidates.push(finalSegment);

  return [...new Set(candidates.map(cleanIdentifier).map(normalizedAgentKey).filter(Boolean))];
}

function cleanIdentifier(value) {
  return String(value)
    .replace(/_(?:Base)?PrimaryAsset$/i, "")
    .replace(/_PC(?:_C)?$/i, "")
    .trim();
}

function normalizedAgentKey(value) {
  return String(value || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
