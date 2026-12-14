// Provenance: git 156de5e3c2ac+dirty · inputs research/decrypto/data/games.jsonl@10fe8a0b1d10
// Written by src/scripts/decrypto-calibrate.ts --write: isotonic fit of real
// interceptions on the Mastermind search's own estimate, even seeds (n 358);
// held out on odd seeds (n 413): Brier 0.3672 raw → 0.2129 fitted.
export const INTERCEPT_KNOTS: readonly (readonly [number, number])[] = [
  [0.02, 0.2121],
  [0.04, 0.4103],
  [0.06, 0.4925],
  [0.1, 0.5455],
  [0.16, 0.6296],
  [0.22, 0.6667],
  [0.31, 0.8372],
  [0.45, 0.9286],
  [0.7, 0.98],
];
// Decode by an AI teammate, same fit (n 530; held out 604:
// Brier 0.0392 raw → 0.0051 fitted).
export const DECODE_KNOTS: readonly (readonly [number, number])[] = [
  [0.32, 0.76],
  [0.64, 0.98],
  [0.94, 0.98],
];
