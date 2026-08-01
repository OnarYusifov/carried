import catalog from "@/replay-extractor/agent-catalog.json";

const agents = catalog.agents as Array<{
  uuid: string;
  developerName: string;
  displayName: string;
  abilities: string[];
}>;

const publicNames = new Map<string, string>();
for (const agent of agents) {
  for (const value of [agent.uuid, agent.developerName, agent.displayName]) {
    publicNames.set(normalize(value), agent.displayName);
  }
}

export function publicAgentName(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "Unknown agent";
  const candidates = [value];
  const characterPath = value.match(/(?:^|\/)Characters\/([^/.]+)/i)?.[1];
  if (characterPath) candidates.push(characterPath);
  const finalSegment = value.split(/[/.]/).filter(Boolean).at(-1);
  if (finalSegment) candidates.push(finalSegment.replace(/_(?:Base)?PrimaryAsset$/i, "").replace(/_PC(?:_C)?$/i, ""));
  for (const candidate of candidates) {
    const displayName = publicNames.get(normalize(candidate));
    if (displayName) return displayName;
  }
  return "Unknown agent";
}

function normalize(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
}
