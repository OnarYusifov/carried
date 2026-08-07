export type ValorantMapAsset = {
  displayName?: string;
  displayIcon?: string;
  listViewIcon?: string;
  splash?: string;
};

export function selectValorantMapImage(
  maps: ValorantMapAsset[],
  requestedName: string,
  kind: "minimap" | "splash",
): string | null {
  const normalizedName = requestedName.trim().toLowerCase();
  const map = maps.find((item) => item.displayName?.trim().toLowerCase() === normalizedName);
  const image = kind === "minimap" ? map?.displayIcon : map?.splash || map?.listViewIcon;
  return typeof image === "string" ? image : null;
}
