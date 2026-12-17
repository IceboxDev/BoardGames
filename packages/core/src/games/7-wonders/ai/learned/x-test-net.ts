/**
 * A fixed pseudo-random SWP3 net for the C++ / TS parity fixture (scholar-x.txt):
 * XFEATS -> 16 -> XPOLICY_OUT, every weight and bias drawn from one LCG
 * (s = s * 1664525 + 1013904223 mod 2^32, value ((s >>> 8) / 2^24 - 0.5) / 4, as
 * float32). tests/xpolicy_test.cpp builds the same bytes.
 */
import { XPOLICY_OUT } from "./net";
import { XFEATS } from "./x-features";

export function testNetBytes(): Uint8Array {
  const sizes = [16, XPOLICY_OUT];
  let floats = 0;
  let prev = XFEATS;
  for (const m of sizes) {
    floats += m * prev + m;
    prev = m;
  }
  const bytes = new Uint8Array(12 + 4 * sizes.length + 4 * floats);
  const view = new DataView(bytes.buffer);
  bytes.set([0x53, 0x57, 0x50, 0x33]); // "SWP3"
  view.setInt32(4, XFEATS, true);
  view.setInt32(8, sizes.length, true);
  let at = 12;
  for (const m of sizes) {
    view.setInt32(at, m, true);
    at += 4;
  }
  let s = 0x2545f491;
  for (let k = 0; k < floats; k++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    view.setFloat32(at, ((s >>> 8) / 16777216 - 0.5) / 4, true);
    at += 4;
  }
  return bytes;
}
