import { request } from "@playwright/test";
export default async function setup() {
  if (!process.env.CI) return;
  const api = await request.newContext({
    baseURL: process.env.SCOUT_E2E_URL || "http://127.0.0.1:8000",
  });
  try {
    for (let i = 0; i < 3; i++) {
      const response = await api.post("/api/import/json", {
        data: {
          source: "synthetic",
          source_id: "ci-demo-" + i,
          map: "de_mirage",
          coordinate_space: "radar",
          players: [{ id: "ci-player", name: "Demonstrationsspelare" }],
          rounds: [
            {
              number: 1,
              start: 0,
              freeze_end: 1000,
              end: 32000,
              positions: [1000, 11000, 21000, 31000].map((t) => ({
                player_id: "ci-player",
                t,
                x: 0.3,
                y: 0.4,
                side: "ct",
              })),
            },
          ],
        },
      });
      if (!response.ok()) throw Error("CI-fixturen kunde inte importeras");
    }
  } finally {
    await api.dispose();
  }
}
