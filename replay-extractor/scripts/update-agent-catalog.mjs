import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = "https://valorant-api.com/v1/agents?isPlayableCharacter=true";
const target = fileURLToPath(new URL("../agent-catalog.json", import.meta.url));
const response = await fetch(source, { signal: AbortSignal.timeout(20_000) });
if (!response.ok) throw new Error(`Agent catalog request failed with HTTP ${response.status}.`);

const payload = await response.json();
if (payload?.status !== 200 || !Array.isArray(payload.data)) {
  throw new Error("Agent catalog response did not contain a playable-agent list.");
}

const agents = payload.data
  .filter((agent) => agent?.isPlayableCharacter === true)
  .map((agent) => ({
    uuid: agent.uuid,
    developerName: agent.developerName,
    displayName: agent.displayName,
    abilities: [...new Set((agent.abilities || []).map((ability) => ability?.displayName).filter(Boolean))],
  }))
  .filter((agent) => agent.uuid && agent.developerName && agent.displayName)
  .sort((a, b) => a.displayName.localeCompare(b.displayName, "en"));

if (agents.length < 20) throw new Error(`Refusing to replace the catalog with only ${agents.length} agents.`);

await writeFile(target, `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  source,
  agents,
}, null, 2)}\n`);

console.log(`Updated ${target} with ${agents.length} playable agents.`);
