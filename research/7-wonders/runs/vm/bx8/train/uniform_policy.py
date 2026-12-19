"""Write a policy net (SWP1) whose priors are uniform: a copy of <in.bin> with the
output layer's weights and biases zeroed, so every move's logit is 0.

usage: python uniform_policy.py <in.policy.bin> <out.policy.bin>

An ablation arm: `puct=1 netcands=0 policy=<this>` runs the PUCT selection rule
with priors that carry no knowledge, on Architect's candidates (as live). Against
`puct=1 netcands=0 policy=<trained>` it isolates what the policy learned; against
live UCB it isolates the selection rule. Don't pair it with netcands=1: equal
logits keep the first `cands` legal uses in engine order (topUsesPolicy), which
is a different candidate set, not a neutral one.
"""
import json
import struct
import sys

src, dst = sys.argv[1], sys.argv[2]
raw = bytearray(open(src, "rb").read())
assert raw[:4] == b"SWP1", f"{src}: not SWP1"
fin, nl = struct.unpack_from("<ii", raw, 4)
outs = list(struct.unpack_from(f"<{nl}i", raw, 12))
off, prev = 12 + 4 * nl, fin
for li, o in enumerate(outs):
    size = 4 * (o * prev + o)
    if li == nl - 1:
        raw[off : off + size] = bytes(size)
    off += size
    prev = o
assert off == len(raw), f"{src}: {len(raw) - off} trailing bytes"
open(dst, "wb").write(raw)
json.dump({"made_from": src, "what": "output layer zeroed: uniform priors", "layers": outs}, open(dst + ".json", "w"),
          indent=1)
print(f"{dst}: uniform priors ({nl} layers, outputs {outs})")
