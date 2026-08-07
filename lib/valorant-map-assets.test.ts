import assert from "node:assert/strict";
import test from "node:test";
import { selectValorantMapImage } from "./valorant-map-assets";

const summit = {
  displayName: "Summit",
  splash: "https://media.valorant-api.com/maps/summit/splash.png",
  listViewIcon: "https://media.valorant-api.com/maps/summit/listviewicon.png",
  displayIcon: "https://media.valorant-api.com/maps/summit/displayicon.png",
};

test("Summit requests keep splash and minimap assets distinct", () => {
  assert.equal(
    selectValorantMapImage([summit], "summit", "splash"),
    summit.splash,
  );
  assert.equal(
    selectValorantMapImage([summit], "Summit", "minimap"),
    summit.displayIcon,
  );
  assert.equal(
    selectValorantMapImage([summit], "Summit", "thumbnail"),
    summit.listViewIcon,
  );
});

test("splash requests fall back to the list view art", () => {
  assert.equal(
    selectValorantMapImage([{ displayName: "Fallback", listViewIcon: "fallback.png" }], "Fallback", "splash"),
    "fallback.png",
  );
});
