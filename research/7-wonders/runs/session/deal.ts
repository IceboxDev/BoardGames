import { createInitialState } from "./src/games/7-wonders/game-engine";
for (const [n, seed, edifice] of [[7, 1128930911, false], [7, 1331537447, false], [7, 810095607, true], [6, 918223932, true]] as const) {
  const gs = createInitialState({ playerCount: n, seed, sideMode: "choose", edifice });
  console.log(n, seed, edifice ? "edifice" : "base", gs.players.map((p) => `${p.wonderId}:${p.side}`).join(" "));
}
