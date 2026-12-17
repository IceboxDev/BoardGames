/**
 * The learned AI's network: a fully connected ReLU net read from an SWP1 file
 * (magic "SWP1", int32 input count, int32 layer count, int32 widths, then per
 * layer float32 weights out x in row-major and biases) — the format of
 * `Mlp::load` in cpp/seven-wonders/src/value.cpp.
 *
 * The forward pass reproduces the C++ one bit for bit: float32 throughout, each
 * output summed over the inputs in order, every product and sum rounded to
 * float32 (the C++ build disables fused multiply-add), zero inputs skipped.
 */
import { FEATS } from "./features";
import { XFEATS } from "./x-features";

/** SWP3 outputs: the action indexes of `x-policy.ts` (cpp include/sw/xpolicy.hpp). */
export const XPOLICY_OUT = 1488;

/** Card type x (play, wonder stage, sell). */
export const POLICY_OUT = 80 * 3;

export interface PolicyNet {
  readonly inputs: number;
  readonly sizes: readonly number[];
  /** Per layer: weights transposed (in x out) — the order the forward pass reads them. */
  readonly wt: readonly Float32Array[];
  readonly bias: readonly Float32Array[];
}

export function decodePolicyNet(bytes: Uint8Array): PolicyNet {
  // SWP1 = trained on every seat's hand, SWP2 = trained without the other hands; Scholar feeds
  // only its own hand either way (features.ts), so both decode alike.
  return decodeNet(bytes, ["SWP1", "SWP2"], FEATS, POLICY_OUT);
}

/** An SWP3 net (Leaders / Cities / Armada, `x-features.ts` -> `x-policy.ts` actions). */
export function decodeXPolicyNet(bytes: Uint8Array): PolicyNet {
  return decodeNet(bytes, ["SWP3"], XFEATS, XPOLICY_OUT);
}

function decodeNet(
  bytes: Uint8Array,
  magics: readonly string[],
  wantIn: number,
  wantOut: number,
): PolicyNet {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (!magics.includes(magic)) throw new Error(`policy net: bad magic ${magic}`);
  const inputs = view.getInt32(4, true);
  const layers = view.getInt32(8, true);
  if (inputs !== wantIn)
    throw new Error(`policy net: ${inputs} inputs, the features are ${wantIn}`);
  let at = 12;
  const sizes: number[] = [];
  for (let l = 0; l < layers; l++, at += 4) sizes.push(view.getInt32(at, true));
  if (sizes[sizes.length - 1] !== wantOut) throw new Error("policy net: wrong output count");
  const wt: Float32Array[] = [];
  const bias: Float32Array[] = [];
  let prev = inputs;
  for (const m of sizes) {
    const t = new Float32Array(prev * m);
    for (let o = 0; o < m; o++)
      for (let i = 0; i < prev; i++, at += 4) t[i * m + o] = view.getFloat32(at, true);
    const b = new Float32Array(m);
    for (let o = 0; o < m; o++, at += 4) b[o] = view.getFloat32(at, true);
    wt.push(t);
    bias.push(b);
    prev = m;
  }
  if (at !== bytes.byteLength) throw new Error("policy net: trailing bytes");
  return { inputs, sizes, wt, bias };
}

const f32 = Math.fround;

/** The last layer's outputs (logits) for input `x`. */
export function forward(net: PolicyNet, x: Float32Array): Float32Array {
  let a = x;
  let prev = net.inputs;
  for (const [l, m] of net.sizes.entries()) {
    const z = Float32Array.from(net.bias[l]);
    const wt = net.wt[l];
    for (let i = 0; i < prev; i++) {
      const xi = a[i];
      if (xi === 0) continue;
      const row = i * m;
      for (let o = 0; o < m; o++) z[o] = f32(z[o] + f32(xi * wt[row + o]));
    }
    if (l + 1 < net.sizes.length) for (let o = 0; o < m; o++) if (!(z[o] > 0)) z[o] = 0;
    a = z;
    prev = m;
  }
  return a;
}

export function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(b64, "base64"));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let loading: Promise<PolicyNet> | null = null;

/** The shipped net (nets/learned.gen.ts, ~3.6 MB), decoded once, on first use. */
export function loadLearnedNet(): Promise<PolicyNet> {
  loading ??= import("./nets/learned.gen").then((m) => decodePolicyNet(fromBase64(m.NET_BASE64)));
  return loading;
}

let loadingX: Promise<PolicyNet> | null = null;

/** The Leaders / Cities / Armada net (nets/learned-x.gen.ts), decoded once, on first use. */
export function loadLearnedXNet(): Promise<PolicyNet> {
  loadingX ??= import("./nets/learned-x.gen").then((m) =>
    decodeXPolicyNet(fromBase64(m.NET_BASE64)),
  );
  return loadingX;
}
