# Self-play rounds and gates (newest first)

## 2026-12-14T07:33:40Z gate CS81: it81k NULL

**Note:** Fix 3: 81k iterations at 7p

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-CS, up to 96 per cell in blocks of 96, sizes 7, opponents arch; decision on wins (Holm across 1 arm(s)); A/A floor |z| n/a from none: no controls on this set and baseline, PROMOTE impossible
- provenance: sw7 sha1 f421d6e200c2f47f, src_hash 7c44e93a82a4ebd4, git 156de5e3c2ac (dirty)
- goal vs arch: **base** 7p 66/96 = 68.8% [58.9-77.1]
- goal vs arch: **it81k** 7p 69/96 = 71.9% [62.2-79.9]
- **it81k** `iters=81000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 66 / arm 69 of 96; only base 13, only arm 16, p 0.71107 (Holm 0.71107), z +0.56; discordant 30%; time x11.917 (111.65 -> 1330.46 s/game)
  - n=7 arch: base 66 / arm 69 of 96; p 0.71107; ms/decision 6090 -> 72571

## 2026-12-14T04:25:36Z gate CS: it9k NULL, it27k NULL

**Note:** Fix 3: compute scaling 3k/9k/27k (fair play, margin is the read)

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-CS, up to 256 per cell in blocks of 256, sizes 6,7, opponents arch; decision on wins (Holm across 2 arm(s)); A/A floor |z| 0.46 from 1 control(s) in this run
- provenance: sw7 sha1 f421d6e200c2f47f, src_hash 7c44e93a82a4ebd4, git 156de5e3c2ac (dirty)
- goal vs arch: **base** 6p 197/256 = 77.0% [71.4-81.7], 7p 171/256 = 66.8% [60.8-72.3]
- goal vs arch: **it9k** 6p 203/256 = 79.3% [73.9-83.8], 7p 160/256 = 62.5% [56.4-68.2]
- goal vs arch: **it27k** 6p 211/256 = 82.4% [77.3-86.6], 7p 177/256 = 69.1% [63.2-74.5]
- goal vs arch: **aa1** 6p 202/256 = 78.9% [73.5-83.5], 7p 171/256 = 66.8% [60.8-72.3]
- **it9k** `iters=9000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 368 / arm 363 of 512; only base 57, only arm 52, p 0.70181 (Holm 0.70181), z -0.48; discordant 21%; time x3.239 (54.53 -> 176.65 s/game)
  - n=6 arch: base 197 / arm 203 of 256; p 0.48846; ms/decision 2550 -> 6943
  - n=7 arch: base 171 / arm 160 of 256; p 0.18485; ms/decision 3377 -> 12256
  - confirmation ['G-CS']: only base 57, only arm 52, p 0.70181
- **it27k** `iters=27000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 368 / arm 388 of 512; only base 52, only arm 72, p 0.08755 (Holm 0.1751), z +1.80; discordant 24%; time x9.44 (54.53 -> 514.8 s/game)
  - n=6 arch: base 197 / arm 211 of 256; p 0.08143; ms/decision 2550 -> 23522
  - n=7 arch: base 171 / arm 177 of 256; p 0.54461; ms/decision 3377 -> 32457
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 368 / arm 373 of 512; only base 57, only arm 62, p 0.71403 (Holm 0.71403), z +0.46; discordant 23%; time x1.811 (54.53 -> 98.78 s/game)
  - n=6 arch: base 197 / arm 202 of 256; p 0.57585; ms/decision 2550 -> 4554
  - n=7 arch: base 171 / arm 171 of 256; p 1.0; ms/decision 3377 -> 6186
  - confirmation ['G-CS', 'G-H7']: only base 119, only arm 120, p 1.0

## 2026-12-14T00:34:33Z gate SO6: me NULL, opp NULL, all NULL

**Note:** Fix 5: the 6p side-choice loss (GOAL1 770 vs 824): only Strategist chooses / only opponents / everyone

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-SO6, up to 512 per cell in blocks of 256, sizes 6, opponents arch; decision on margin (Holm across 3 arm(s)); A/A floor |z| 1.48 from 1 control(s) in this run
- provenance: sw7 sha1 c75526237ff55e89, src_hash 7bfeb742c3637ca3, git 156de5e3c2ac (dirty)
- goal vs arch: **base** 6p 400/512 = 78.1% [74.3-81.5]
- goal vs arch: **me** 6p 418/512 = 81.6% [78.1-84.8]
- goal vs arch: **opp** 6p 200/256 = 78.1% [72.7-82.8]
- goal vs arch: **all** 6p 416/512 = 81.2% [77.6-84.4]
- goal vs arch: **aa1** 6p 206/256 = 80.5% [75.2-84.9]
- **me** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=me`: NULL — base 400 / arm 418 of 512; only base 28, only arm 46, p 0.04739, z +2.09; margin +0.42 [-0.10, +0.95] (z +1.57); Holm 0.34557 on margin; discordant 14%; time x0.934 (93.24 -> 87.1 s/game)
  - n=6 arch: base 400 / arm 418 of 512; p 0.04739; ms/decision 5040 -> 4653
- **opp** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=opp`: NULL — base 198 / arm 200 of 256; only base 34, only arm 36, p 0.90497, z +0.24; margin -0.76 [-1.86, +0.34] (z -1.36); Holm 0.3496 on margin; discordant 27%; time x0.936 (94.56 -> 88.53 s/game); stopped look 1: futility (margin z -1.36)
  - n=6 arch: base 198 / arm 200 of 256; p 0.90497; ms/decision 5132 -> 4805
- **all** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=choose`: NULL — base 400 / arm 416 of 512; only base 64, only arm 80, p 0.21115, z +1.33; margin +0.46 [-0.35, +1.26] (z +1.11); Holm 0.3496 on margin; discordant 28%; time x0.96 (93.24 -> 89.51 s/game)
  - n=6 arch: base 400 / arm 416 of 512; p 0.21115; ms/decision 5040 -> 4780
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 198 / arm 206 of 256; only base 16, only arm 24, p 0.26819, z +1.26; margin +0.57 [-0.19, +1.32] (z +1.48); Holm 0.26819 on margin; discordant 16%; time x1.006 (94.56 -> 95.11 s/game)
  - n=6 arch: base 198 / arm 206 of 256; p 0.26819; ms/decision 5132 -> 5162

## 2026-12-13T17:29:46Z gate GOAL1: dealt NULL

**Note:** GOAL1 baseline: live Strategist (b42) vs N-1 Architects, every seat chooses its side; dealt-sides reference arm

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=choose`
- deals: set GOAL1, up to 1024 per cell in blocks of 256, sizes 3,4,5,6,7, opponents arch; decision on wins (Holm across 1 arm(s)); A/A floor |z| n/a from none: no controls on this set and baseline, PROMOTE impossible
- provenance: sw7 sha1 f421d6e200c2f47f, src_hash 7c44e93a82a4ebd4, git 156de5e3c2ac (dirty)
- goal vs arch: **base** 3p 1018/1024 = 99.4% [98.7-99.7], 4p 988/1024 = 96.5% [95.2-97.5], 5p 898/1024 = 87.7% [85.5-89.6], 6p 770/1024 = 75.2% [72.5-77.7], 7p 693/1024 = 67.7% [64.8-70.5]
- goal vs arch: **dealt** 3p 1018/1024 = 99.4% [98.7-99.7], 4p 983/1024 = 96.0% [94.6-97.0], 5p 910/1024 = 88.9% [86.8-90.6], 6p 824/1024 = 80.5% [77.9-82.8], 7p 675/1024 = 65.9% [63.0-68.8]
- **dealt** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 4367 / arm 4410 of 5120; only base 425, only arm 468, p 0.15984 (Holm 0.15984), z +1.44; discordant 17%; time x1.004 (34.05 -> 34.18 s/game)
  - n=3 arch: base 1018 / arm 1018 of 1024; p 1.0; ms/decision 637 -> 649
  - n=4 arch: base 988 / arm 983 of 1024; p 0.62014; ms/decision 1056 -> 1069
  - n=5 arch: base 898 / arm 910 of 1024; p 0.38157; ms/decision 1614 -> 1642
  - n=6 arch: base 770 / arm 824 of 1024; p 0.00281; ms/decision 2466 -> 2497
  - n=7 arch: base 693 / arm 675 of 1024; p 0.35938; ms/decision 3354 -> 3411

## 2026-12-13T05:13:58Z gate HD: netD NULL, netDf NULL, netD48 NULL

**Note:** Fix 1-3: leaf-trained nets vs live net4 at equal iterations; netD48 spends the leaf speed on iterations

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-HD, up to 512 per cell in blocks of 256, sizes 5,6,7, opponents arch; decision on wins (Holm across 3 arm(s)); A/A floor |z| 0.16 from 1 control(s) in this run
- provenance: sw7 sha1 eda03202714cd6a3, src_hash 3b4980d0701d3143, git 156de5e3c2ac (dirty)
- goal vs arch: **base** 5p 453/512 = 88.5% [85.4-91.0], 6p 400/512 = 78.1% [74.3-81.5], 7p 337/512 = 65.8% [61.6-69.8]
- goal vs arch: **netD** 5p 458/512 = 89.5% [86.5-91.8], 6p 373/512 = 72.9% [68.8-76.5], 7p 339/512 = 66.2% [62.0-70.2]
- goal vs arch: **netDf** 5p 454/512 = 88.7% [85.6-91.1], 6p 390/512 = 76.2% [72.3-79.7], 7p 340/512 = 66.4% [62.2-70.4]
- goal vs arch: **netD48** 5p 462/512 = 90.2% [87.4-92.5], 6p 399/512 = 77.9% [74.1-81.3], 7p 334/512 = 65.2% [61.0-69.2]
- goal vs arch: **aa1** 5p 225/256 = 87.9% [83.3-91.3], 6p 199/256 = 77.7% [72.2-82.4], 7p 176/256 = 68.8% [62.8-74.1]
- **netD** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/netD.bin`: NULL — base 1190 / arm 1170 of 1536; only base 193, only arm 173, p 0.32064 (Holm 0.96192), z -1.04; discordant 24%; time x1.003 (45.67 -> 45.79 s/game)
  - n=5 arch: base 453 / arm 458 of 512; p 0.63531; ms/decision 1628 -> 1636
  - n=6 arch: base 400 / arm 373 of 512; p 0.02274; ms/decision 2425 -> 2422
  - n=7 arch: base 337 / arm 339 of 512; p 0.93779; ms/decision 3376 -> 3391
- **netDf** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/netDf.bin`: NULL — base 1190 / arm 1184 of 1536; only base 177, only arm 171, p 0.78872 (Holm 1.0), z -0.32; discordant 23%; time x0.975 (45.67 -> 44.53 s/game)
  - n=5 arch: base 453 / arm 454 of 512; p 1.0; ms/decision 1628 -> 1610
  - n=6 arch: base 400 / arm 390 of 512; p 0.41907; ms/decision 2425 -> 2379
  - n=7 arch: base 337 / arm 340 of 512; p 0.87078; ms/decision 3376 -> 3256
- **netD48** `iters=4800 worlds=1000 hybrid=1 endgame=3 net=val/netD.bin`: NULL — base 1190 / arm 1195 of 1536; only base 184, only arm 189, p 0.83596 (Holm 1.0), z +0.26; discordant 24%; time x1.281 (45.67 -> 58.48 s/game)
  - n=5 arch: base 453 / arm 462 of 512; p 0.34918; ms/decision 1628 -> 2185
  - n=6 arch: base 400 / arm 399 of 512; p 1.0; ms/decision 2425 -> 3144
  - n=7 arch: base 337 / arm 334 of 512; p 0.87779; ms/decision 3376 -> 4180
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 602 / arm 600 of 768; only base 78, only arm 76, p 0.93581 (Holm 0.93581), z -0.16; discordant 20%; time x0.961 (46.64 -> 44.82 s/game)
  - n=5 arch: base 227 / arm 225 of 256; p 0.87463; ms/decision 1644 -> 1640
  - n=6 arch: base 201 / arm 199 of 256; p 0.89192; ms/decision 2481 -> 2374
  - n=7 arch: base 174 / arm 176 of 256; p 0.89742; ms/decision 3465 -> 3285

## 2026-12-12T16:54:25Z gate H7: nonet NULL, nonet18 NULL

**Note:** H6 follow-up: nonet +3.9/+3.5 pts at 6/7p, -2 at 5p; confirm on fresh deals and test a budget-fitting cut

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H7, up to 512 per cell in blocks of 256, sizes 6,7, opponents arch; decision on wins (Holm across 2 arm(s)); A/A floor |z| 0.36 from 1 control(s) in this run
- provenance: sw7 sha1 419a5af15cd94c3d, src_hash b350d6f32c66cc1e, git none (unknown)
- goal vs arch: **base** 6p 395/512 = 77.1% [73.3-80.6], 7p 338/512 = 66.0% [61.8-70.0]
- goal vs arch: **nonet** 6p 398/512 = 77.7% [73.9-81.1], 7p 347/512 = 67.8% [63.6-71.7]
- goal vs arch: **nonet18** 6p 178/256 = 69.5% [63.6-74.9], 7p 166/256 = 64.8% [58.8-70.4]
- goal vs arch: **aa1** 6p 198/256 = 77.3% [71.8-82.0], 7p 158/256 = 61.7% [55.6-67.5]
- **nonet** `iters=3000 worlds=1000 endgame=3`: NULL — base 733 / arm 745 of 1024; only base 139, only arm 151, p 0.51839 (Holm 0.51839), z +0.70; discordant 28%
  - n=6 arch: base 395 / arm 398 of 512; p 0.8624; ms/decision 2475 -> 4188
  - n=7 arch: base 338 / arm 347 of 512; p 0.5233; ms/decision 3423 -> 5328
- **nonet18** `iters=1800 worlds=1000 endgame=3`: NULL — base 360 / arm 344 of 512; only base 90, only arm 74, p 0.24139 (Holm 0.48278), z -1.25; discordant 32%; stopped look 1: futility (z -1.25)
  - n=6 arch: base 197 / arm 178 of 256; p 0.04752; ms/decision 2442 -> 2938
  - n=7 arch: base 163 / arm 166 of 256; p 0.82431; ms/decision 3381 -> 3956
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 360 / arm 356 of 512; only base 62, only arm 58, p 0.78433 (Holm 0.78433), z -0.36; discordant 23%
  - n=6 arch: base 197 / arm 198 of 256; p 1.0; ms/decision 2442 -> 2511
  - n=7 arch: base 163 / arm 158 of 256; p 0.62541; ms/decision 3381 -> 3379
  - confirmation ['G-H7']: only base 62, only arm 58, p 0.78433

## 2026-12-12T08:11:56Z gate H6: nonet NULL

**Note:** exact rollouts (no net) vs net4 hybrid leaves; latency not judged here

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H6, up to 256 per cell in blocks of 128, sizes 3,4,5,6,7, opponents arch; decision on wins (Holm across 1 arm(s)); A/A floor |z| 0.30 from 1 control(s) in this run
- provenance: sw7 sha1 419a5af15cd94c3d, src_hash b350d6f32c66cc1e, git none (unknown)
- goal vs arch: **base** 3p 256/256 = 100.0% [98.5-100.0], 4p 248/256 = 96.9% [94.0-98.4], 5p 232/256 = 90.6% [86.4-93.6], 6p 189/256 = 73.8% [68.1-78.8], 7p 164/256 = 64.1% [58.0-69.7]
- goal vs arch: **nonet** 3p 256/256 = 100.0% [98.5-100.0], 4p 248/256 = 96.9% [94.0-98.4], 5p 227/256 = 88.7% [84.2-92.0], 6p 199/256 = 77.7% [72.2-82.4], 7p 173/256 = 67.6% [61.6-73.0]
- goal vs arch: **aa1** 3p 127/128 = 99.2% [95.7-99.9], 4p 123/128 = 96.1% [91.2-98.3], 5p 111/128 = 86.7% [79.8-91.5], 6p 100/128 = 78.1% [70.2-84.4], 7p 75/128 = 58.6% [49.9-66.8]
- **nonet** `iters=3000 worlds=1000 endgame=3`: NULL — base 1089 / arm 1103 of 1280; only base 104, only arm 118, p 0.38298 (Holm 0.38298), z +0.94; discordant 17%
  - n=3 arch: base 256 / arm 256 of 256; p 1.0; ms/decision 656 -> 1154
  - n=4 arch: base 248 / arm 248 of 256; p 1.0; ms/decision 1059 -> 1957
  - n=5 arch: base 232 / arm 227 of 256; p 0.54238; ms/decision 1617 -> 2902
  - n=6 arch: base 189 / arm 199 of 256; p 0.30817; ms/decision 2537 -> 4188
  - n=7 arch: base 164 / arm 173 of 256; p 0.39119; ms/decision 3364 -> 5190
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 539 / arm 536 of 640; only base 50, only arm 47, p 0.83921 (Holm 0.83921), z -0.30; discordant 15%
  - n=3 arch: base 128 / arm 127 of 128; p 1.0; ms/decision 659 -> 640
  - n=4 arch: base 125 / arm 123 of 128; p 0.6875; ms/decision 1073 -> 1022
  - n=5 arch: base 114 / arm 111 of 128; p 0.66362; ms/decision 1627 -> 1564
  - n=6 arch: base 96 / arm 100 of 128; p 0.59661; ms/decision 2570 -> 2436
  - n=7 arch: base 76 / arm 75 of 128; p 1.0; ms/decision 3394 -> 3294
  - confirmation ['G-H6']: only base 50, only arm 47, p 0.83921

## 2026-12-12T04:51:37Z gate H5: mine NULL, all NULL

**Note:** side choice: Strategist alone (mine), every seat (all), vs dealt sides

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H5, up to 256 per cell in blocks of 128, sizes 3,4,5,6,7, opponents arch; decision on wins (Holm across 2 arm(s)); A/A floor |z| 0.33 from 1 control(s) in this run
- provenance: sw7 sha1 bc5787355cafd8d0, src_hash 7fec84ea96389c54, git none (unknown)
- goal vs arch: **base** 3p 255/256 = 99.6% [97.8-99.9], 4p 247/256 = 96.5% [93.5-98.1], 5p 228/256 = 89.1% [84.7-92.3], 6p 212/256 = 82.8% [77.7-86.9], 7p 164/256 = 64.1% [58.0-69.7]
- goal vs arch: **mine** 3p 255/256 = 99.6% [97.8-99.9], 4p 246/256 = 96.1% [93.0-97.9], 5p 226/256 = 88.3% [83.8-91.7], 6p 206/256 = 80.5% [75.2-84.9], 7p 167/256 = 65.2% [59.2-70.8]
- goal vs arch: **all** 3p 128/128 = 100.0% [97.1-100.0], 4p 123/128 = 96.1% [91.2-98.3], 5p 109/128 = 85.2% [78.0-90.3], 6p 103/128 = 80.5% [72.8-86.4], 7p 75/128 = 58.6% [49.9-66.8]
- goal vs arch: **aa1** 3p 127/128 = 99.2% [95.7-99.9], 4p 124/128 = 96.9% [92.2-98.8], 5p 112/128 = 87.5% [80.7-92.2], 6p 109/128 = 85.2% [78.0-90.3], 7p 80/128 = 62.5% [53.9-70.4]
- **mine** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=me`: NULL — base 1106 / arm 1100 of 1280; only base 57, only arm 51, p 0.63063 (Holm 0.68516), z -0.58; discordant 8%
  - n=3 arch: base 255 / arm 255 of 256; p 1.0; ms/decision 1136 -> 788
  - n=4 arch: base 247 / arm 246 of 256; p 1.0; ms/decision 1232 -> 1247
  - n=5 arch: base 228 / arm 226 of 256; p 0.83181; ms/decision 1993 -> 1926
  - n=6 arch: base 212 / arm 206 of 256; p 0.36159; ms/decision 2917 -> 2895
  - n=7 arch: base 164 / arm 167 of 256; p 0.77977; ms/decision 4097 -> 4112
- **all** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=choose`: NULL — base 549 / arm 538 of 640; only base 61, only arm 50, p 0.34258 (Holm 0.68516), z -1.04; discordant 17%; stopped look 1: futility (z -1.04)
  - n=3 arch: base 127 / arm 128 of 128; p 1.0; ms/decision 932 -> 902
  - n=4 arch: base 121 / arm 123 of 128; p 0.75391; ms/decision 1342 -> 1525
  - n=5 arch: base 111 / arm 109 of 128; p 0.80362; ms/decision 2276 -> 2014
  - n=6 arch: base 109 / arm 103 of 128; p 0.40503; ms/decision 3217 -> 3174
  - n=7 arch: base 81 / arm 75 of 128; p 0.47088; ms/decision 4791 -> 4499
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 549 / arm 552 of 640; only base 39, only arm 42, p 0.82431 (Holm 0.82431), z +0.33; discordant 13%
  - n=3 arch: base 127 / arm 127 of 128; p 1.0; ms/decision 932 -> 883
  - n=4 arch: base 121 / arm 124 of 128; p 0.375; ms/decision 1342 -> 1495
  - n=5 arch: base 111 / arm 112 of 128; p 1.0; ms/decision 2276 -> 2159
  - n=6 arch: base 109 / arm 109 of 128; p 1.0; ms/decision 3217 -> 3304
  - n=7 arch: base 81 / arm 80 of 128; p 1.0; ms/decision 4791 -> 4717

## 2026-12-11T22:47:08Z gate H5a: H5a NULL

**Note:** side table: one Architect seat picks its side by the table, others dealt

- base: `me=arch`
- deals: set G-H5a, up to 2000 per cell in blocks of 2000, sizes 3,4,5,6,7, opponents arch; decision on wins (Holm across 1 arm(s)); A/A floor |z| n/a from none: no controls on this set and baseline, PROMOTE impossible
- provenance: sw7 sha1 bc5787355cafd8d0, src_hash 7fec84ea96389c54, git none (unknown)
- goal vs arch: **base** 3p 684/2000 = 34.2% [32.1-36.3], 4p 495/2000 = 24.8% [22.9-26.7], 5p 369/2000 = 18.4% [16.8-20.2], 6p 361/2000 = 18.1% [16.4-19.8], 7p 277/2000 = 13.9% [12.4-15.4]
- goal vs arch: **H5a** 3p 717/2000 = 35.9% [33.8-38.0], 4p 533/2000 = 26.7% [24.8-28.6], 5p 408/2000 = 20.4% [18.7-22.2], 6p 382/2000 = 19.1% [17.4-20.9], 7p 307/2000 = 15.3% [13.8-17.0]
- **H5a** `me=arch sides=me`: NULL — base 2186 / arm 2347 of 10000; only base 456, only arm 617, p 0.0 (Holm 0.0), z +4.92; discordant 11%
  - n=3 arch: base 684 / arm 717 of 2000; p 0.03582; ms/decision 0 -> 0
  - n=4 arch: base 495 / arm 533 of 2000; p 0.03019; ms/decision 0 -> 0
  - n=5 arch: base 369 / arm 408 of 2000; p 0.00416; ms/decision 0 -> 0
  - n=6 arch: base 361 / arm 382 of 2000; p 0.18034; ms/decision 0 -> 0
  - n=7 arch: base 277 / arm 307 of 2000; p 0.01684; ms/decision 0 -> 0

## 2026-12-10T16:39:11Z gate H3O: obs1 NULL

**Note:** strategy fusion: obs=1 branches on the next hand passed (inference already at the posterior, inferbench)

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H2, up to 384 per cell in blocks of 128, sizes 6,7, opponents arch; decision on wins (Holm across 1 arm(s)); A/A floor |z| 1.24 from 2 earlier control(s) on G-H2 (H3S)
- provenance: sw7 sha1 fb153b9561fcb9fd, src_hash 83a82c541b104ec7, git none (clean)
- goal vs arch: **base** 6p 102/128 = 79.7% [71.9-85.7], 7p 78/128 = 60.9% [52.3-69.0]
- goal vs arch: **obs1** 6p 93/128 = 72.7% [64.4-79.6], 7p 70/128 = 54.7% [46.1-63.0]
- **obs1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin obs=1`: NULL — base 180 / arm 163 of 256; only base 48, only arm 31, p 0.07116 (Holm 0.07116), z -1.91; discordant 31%; stopped look 1: futility (z -1.91)
  - n=6 arch: base 102 / arm 93 of 128; p 0.19959; ms/decision 2511 -> 2315
  - n=7 arch: base 78 / arm 70 of 128; p 0.26819; ms/decision 3433 -> 3142

## 2026-12-10T16:19:13Z gate H3S: it6k NULL, it9k NULL

**Note:** search compute vs Architect (H1 it9k: 7p arch +22, p 0.005 uncorrected)

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H2, up to 384 per cell in blocks of 128, sizes 6,7, opponents arch; decision on wins (Holm across 2 arm(s)); A/A floor |z| 1.24 from 2 control(s) in this run
- provenance: sw7 sha1 f4ecd0aae30ea948, src_hash 83a82c541b104ec7, git none (clean)
- goal vs arch: **base** 6p 293/384 = 76.3% [71.8-80.3], 7p 237/384 = 61.7% [56.8-66.4]
- goal vs arch: **it6k** 6p 300/384 = 78.1% [73.7-82.0], 7p 253/384 = 65.9% [61.0-70.5]
- goal vs arch: **it9k** 6p 298/384 = 77.6% [73.2-81.5], 7p 262/384 = 68.2% [63.4-72.7]
- goal vs arch: **aa1** 6p 93/128 = 72.7% [64.4-79.6], 7p 76/128 = 59.4% [50.7-67.5]
- goal vs arch: **aa2** 6p 102/128 = 79.7% [71.9-85.7], 7p 81/128 = 63.3% [54.7-71.1]
- **it6k** `iters=6000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 530 / arm 553 of 768; only base 66, only arm 89, p 0.07688 (Holm 0.08008), z +1.85; discordant 20%
  - n=6 arch: base 293 / arm 300 of 384; p 0.49438; ms/decision 2509 -> 3836
  - n=7 arch: base 237 / arm 253 of 384; p 0.08878; ms/decision 3365 -> 4947
- **it9k** `iters=9000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 530 / arm 560 of 768; only base 85, only arm 115, p 0.04004 (Holm 0.08008), z +2.12; discordant 26%
  - n=6 arch: base 293 / arm 298 of 384; p 0.67522; ms/decision 2509 -> 5077
  - n=7 arch: base 237 / arm 262 of 384; p 0.02109; ms/decision 3365 -> 6418
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 180 / arm 169 of 256; only base 45, only arm 34, p 0.26043 (Holm 0.26043), z -1.24; discordant 31%
  - n=6 arch: base 102 / arm 93 of 128; p 0.21102; ms/decision 2511 -> 2548
  - n=7 arch: base 78 / arm 76 of 128; p 0.87141; ms/decision 3433 -> 3376
- **aa2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=2`: CONTROL — base 180 / arm 183 of 256; only base 27, only arm 30, p 0.79137 (Holm 0.79137), z +0.40; discordant 22%
  - n=6 arch: base 102 / arm 102 of 128; p 1.0; ms/decision 2511 -> 2468
  - n=7 arch: base 78 / arm 81 of 128; p 0.7201; ms/decision 3433 -> 3329

## 2026-12-10T12:49:17Z gate H3C: peek1 NULL, peek2 NULL

**Note:** ceiling vs Architect: peek=1 true state, peek=2 true hands+pile (diagnostic, not deployable)

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H2, up to 384 per cell in blocks of 128, sizes 6,7, opponents arch; decision on wins (Holm across 2 arm(s)); A/A floor |z| n/a from none: no controls on this set and baseline, PROMOTE impossible
- provenance: sw7 sha1 f4ecd0aae30ea948, src_hash 83a82c541b104ec7, git none (clean)
- goal vs arch: **base** 6p 293/384 = 76.3% [71.8-80.3], 7p 237/384 = 61.7% [56.8-66.4]
- goal vs arch: **peek1** 6p 364/384 = 94.8% [92.1-96.6], 7p 352/384 = 91.7% [88.5-94.0]
- goal vs arch: **peek2** 6p 365/384 = 95.0% [92.4-96.8], 7p 349/384 = 90.9% [87.6-93.4]
- **peek1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin peek=1`: NULL — base 530 / arm 716 of 768; only base 24, only arm 210, p 0.0 (Holm 0.0), z +12.16; discordant 30%
  - n=6 arch: base 293 / arm 364 of 384; p 0.0; ms/decision 2509 -> 473
  - n=7 arch: base 237 / arm 352 of 384; p 0.0; ms/decision 3365 -> 551
- **peek2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin peek=2`: NULL — base 530 / arm 714 of 768; only base 27, only arm 211, p 0.0 (Holm 0.0), z +11.93; discordant 31%
  - n=6 arch: base 293 / arm 365 of 384; p 0.0; ms/decision 2509 -> 2098
  - n=7 arch: base 237 / arm 349 of 384; p 0.0; ms/decision 3365 -> 2895

## 2026-12-10T09:34:51Z gate H2P: H2P NULL

**Note:** peek=3 (true deck2/3) diagnostic, not deployable

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H2, up to 384 per cell in blocks of 128, sizes 6,7, opponents arch,tuned,tunedx; decision on wins (Holm across 1 arm(s)); A/A floor |z| 0.00 from 0 control(s)
- **H2P** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin peek=3`: NULL — base 899 / arm 879 of 1536; only base 250, only arm 230, p 0.38584 (Holm 0.38584), z -0.91; discordant 31%; stopped look 2: futility (z -0.91)
  - n=6 arch: base 198 / arm 194 of 256; p 0.71223; ms/decision 2507 -> 2207
  - n=6 tuned: base 148 / arm 138 of 256; p 0.34814; ms/decision 1487 -> 1223
  - n=6 tunedx: base 142 / arm 133 of 256; p 0.37417; ms/decision 1498 -> 1210
  - n=7 arch: base 157 / arm 166 of 256; p 0.33556; ms/decision 3376 -> 3127
  - n=7 tuned: base 128 / arm 127 of 256; p 1.0; ms/decision 1770 -> 1507
  - n=7 tunedx: base 126 / arm 121 of 256; p 0.65699; ms/decision 1743 -> 1493

## 2026-12-10T08:20:50Z gate H2: om1 NULL, om2 NULL, om3 REJECT

**Note:** opponent model; tunedx = held-out opponent (weights tuned for another size)

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H2, up to 384 per cell in blocks of 128, sizes 6,7, opponents arch,tuned,tunedx; decision on wins (Holm across 3 arm(s)); A/A floor |z| 0.20 from 3 control(s)
- **om1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin oppmodel=1`: NULL — base 1353 / arm 1365 of 2304; only base 257, only arm 269, p 0.63154 (Holm 0.63154), z +0.52; discordant 23%
  - n=6 arch: base 293 / arm 293 of 384; p 1.0; ms/decision 2509 -> 2501
  - n=6 tuned: base 224 / arm 217 of 384; p 0.59168; ms/decision 1485 -> 6310
  - n=6 tunedx: base 216 / arm 237 of 384; p 0.09177; ms/decision 1500 -> 6243
  - n=7 arch: base 237 / arm 237 of 384; p 1.0; ms/decision 3365 -> 3389
  - n=7 tuned: base 188 / arm 196 of 384; p 0.54251; ms/decision 1764 -> 7425
  - n=7 tunedx: base 195 / arm 185 of 384; p 0.42644; ms/decision 1739 -> 7389
- **om2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin oppmodel=2`: NULL — base 456 / arm 431 of 768; only base 99, only arm 74, p 0.06774 (Holm 0.13548), z -1.90; discordant 23%; stopped look 1: futility (z -1.90)
  - n=6 arch: base 102 / arm 102 of 128; p 1.0; ms/decision 2511 -> 2497
  - n=6 tuned: base 76 / arm 67 of 128; p 0.21102; ms/decision 1488 -> 33943
  - n=6 tunedx: base 71 / arm 74 of 128; p 0.75523; ms/decision 1509 -> 35224
  - n=7 arch: base 78 / arm 78 of 128; p 1.0; ms/decision 3433 -> 3433
  - n=7 tuned: base 64 / arm 59 of 128; p 0.55148; ms/decision 1796 -> 45122
  - n=7 tunedx: base 65 / arm 51 of 128; p 0.05408; ms/decision 1757 -> 43443
- **om3** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin oppmodel=3 policy=sp/r2p4.policy.bin`: REJECT — base 456 / arm 413 of 768; only base 111, only arm 68, p 0.00162 (Holm 0.00486), z -3.21; discordant 23%; stopped look 1: futility (z -3.21)
  - n=6 arch: base 102 / arm 102 of 128; p 1.0; ms/decision 2511 -> 2463
  - n=6 tuned: base 76 / arm 57 of 128; p 0.00432; ms/decision 1488 -> 7653
  - n=6 tunedx: base 71 / arm 55 of 128; p 0.0259; ms/decision 1509 -> 7705
  - n=7 arch: base 78 / arm 78 of 128; p 1.0; ms/decision 3433 -> 3363
  - n=7 tuned: base 64 / arm 63 of 128; p 1.0; ms/decision 1796 -> 9483
  - n=7 tunedx: base 65 / arm 58 of 128; p 0.3713; ms/decision 1757 -> 9482
- **aa1** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: CONTROL — base 456 / arm 453 of 768; only base 117, only arm 114, p 0.89535 (Holm 0.89535), z -0.20; discordant 30%
  - n=6 arch: base 102 / arm 93 of 128; p 0.21102; ms/decision 2511 -> 2548
  - n=6 tuned: base 76 / arm 70 of 128; p 0.36159; ms/decision 1488 -> 1472
  - n=6 tunedx: base 71 / arm 75 of 128; p 0.60759; ms/decision 1509 -> 1470
  - n=7 arch: base 78 / arm 76 of 128; p 0.87141; ms/decision 3433 -> 3376
  - n=7 tuned: base 64 / arm 62 of 128; p 0.883; ms/decision 1796 -> 1746
  - n=7 tunedx: base 65 / arm 77 of 128; p 0.08843; ms/decision 1757 -> 1725
  - confirmation ['G-H2']: only base 117, only arm 114, p 0.89535
- **aa2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=2`: CONTROL — base 456 / arm 454 of 768; only base 104, only arm 102, p 0.94448 (Holm 0.94448), z -0.14; discordant 27%
  - n=6 arch: base 102 / arm 102 of 128; p 1.0; ms/decision 2511 -> 2468
  - n=6 tuned: base 76 / arm 69 of 128; p 0.29621; ms/decision 1488 -> 1455
  - n=6 tunedx: base 71 / arm 66 of 128; p 0.48685; ms/decision 1509 -> 1485
  - n=7 arch: base 78 / arm 81 of 128; p 0.7201; ms/decision 3433 -> 3329
  - n=7 tuned: base 64 / arm 66 of 128; p 0.883; ms/decision 1796 -> 1740
  - n=7 tunedx: base 65 / arm 70 of 128; p 0.51138; ms/decision 1757 -> 1725
- **aa3** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=3`: CONTROL — base 456 / arm 455 of 768; only base 113, only arm 112, p 1.0 (Holm 1.0), z -0.07; discordant 29%
  - n=6 arch: base 102 / arm 97 of 128; p 0.51138; ms/decision 2511 -> 2504
  - n=6 tuned: base 76 / arm 72 of 128; p 0.61772; ms/decision 1488 -> 1469
  - n=6 tunedx: base 71 / arm 69 of 128; p 0.86417; ms/decision 1509 -> 1484
  - n=7 arch: base 78 / arm 86 of 128; p 0.24298; ms/decision 3433 -> 3327
  - n=7 tuned: base 64 / arm 62 of 128; p 0.883; ms/decision 1796 -> 1766
  - n=7 tunedx: base 65 / arm 69 of 128; p 0.61772; ms/decision 1757 -> 1717

## 2026-12-08T13:33:52Z gate R3: polR2 NULL, valR3 NULL, polR3 NULL, bothR3 NULL

**Note:** R3: bot-game value net, R2+R3 policy, R2 policy third set

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R3, 256 per cell, sizes 6,7, opponents arch,tuned; decision on wins (Holm across 4 arm(s))
- **polR2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin policy=sp/r2p4.policy.bin puct=1 netcands=1`: NULL — base 0 / arm 0 of 0; only base 0, only arm 0, p 1.0 (Holm 1.0); discordant 0%; margin +0.00 [-inf, +inf]
  - n=6 arch: base 0 / arm 0; p 1.0; margin +0.00; ms/decision 0 -> 0
  - n=6 tuned: base 0 / arm 0; p 1.0; margin +0.00; ms/decision 0 -> 0
  - n=7 arch: base 0 / arm 0; p 1.0; margin +0.00; ms/decision 0 -> 0
  - n=7 tuned: base 0 / arm 0; p 1.0; margin +0.00; ms/decision 0 -> 0
  - confirmation ['G-R2c', 'G-R3']: only base 132, only arm 165, p 0.06315
- **valR3** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/r3ft.value.bin`: NULL — base 667 / arm 667 of 1024; only base 0, only arm 0, p 1.0 (Holm 1.0); discordant 0%; margin +0.00 [+0.00, +0.00]
  - n=6 arch: base 198 / arm 198; p 1.0; margin +0.00; ms/decision 2568 -> 2532
  - n=6 tuned: base 153 / arm 153; p 1.0; margin +0.00; ms/decision 1531 -> 1525
  - n=7 arch: base 175 / arm 175; p 1.0; margin +0.00; ms/decision 3455 -> 3432
  - n=7 tuned: base 141 / arm 141; p 1.0; margin +0.00; ms/decision 1789 -> 1800
- **polR3** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin policy=sp/r3p4.policy.bin puct=1 netcands=1`: NULL — base 667 / arm 677 of 1024; only base 155, only arm 165, p 0.61495 (Holm 1.0); discordant 31%; margin -0.05 [-0.58, +0.48]
  - n=6 arch: base 198 / arm 209; p 0.20003; margin +0.27; ms/decision 2568 -> 4612
  - n=6 tuned: base 153 / arm 153; p 1.0; margin -0.46; ms/decision 1531 -> 3502
  - n=7 arch: base 175 / arm 171; p 0.72755; margin +0.01; ms/decision 3455 -> 5466
  - n=7 tuned: base 141 / arm 144; p 0.8439; margin -0.02; ms/decision 1789 -> 3704
- **bothR3** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/r3ft.value.bin policy=sp/r3p4.policy.bin puct=1 netcands=1`: NULL — base 667 / arm 677 of 1024; only base 155, only arm 165, p 0.61495 (Holm 1.0); discordant 31%; margin -0.05 [-0.58, +0.48]
  - n=6 arch: base 198 / arm 209; p 0.20003; margin +0.27; ms/decision 2568 -> 4594
  - n=6 tuned: base 153 / arm 153; p 1.0; margin -0.46; ms/decision 1531 -> 3455
  - n=7 arch: base 175 / arm 171; p 0.72755; margin +0.01; ms/decision 3455 -> 5530
  - n=7 tuned: base 141 / arm 144; p 0.8439; margin -0.02; ms/decision 1789 -> 3737

## 2026-12-08T05:25:44Z gate H1: aa NULL, it9k NULL, peek2 PROMOTE (provisional), mw05 NULL, punif NULL, pr2 NULL, roots3 NULL, mw02 NULL

**Note:** headroom: noise floor, search, information, reward, prior

- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-H1, 256 per cell, sizes 6,7, opponents arch,tuned; decision on wins (Holm across 8 arm(s))
- **aa** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sseed=1`: NULL — base 645 / arm 616 of 1024; only base 144, only arm 115, p 0.08169 (Holm 0.49014); discordant 25%; margin -0.50 [-0.96, -0.04]
  - n=6 arch: base 205 / arm 201; p 0.66547; margin -0.25; ms/decision 2918 -> 2732
  - n=6 tuned: base 145 / arm 139; p 0.56138; margin -0.77; ms/decision 1696 -> 1803
  - n=7 arch: base 161 / arm 154; p 0.47037; margin -0.09; ms/decision 3897 -> 4025
  - n=7 tuned: base 134 / arm 122; p 0.18181; margin -0.90; ms/decision 1954 -> 1980
- **it9k** `iters=9000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`: NULL — base 645 / arm 667 of 1024; only base 108, only arm 130, p 0.17331 (Holm 0.69324); discordant 23%; margin +0.71 [+0.28, +1.15]
  - n=6 arch: base 205 / arm 202; p 0.76079; margin +0.39; ms/decision 2918 -> 5589
  - n=6 tuned: base 145 / arm 155; p 0.28878; margin +1.09; ms/decision 1696 -> 4522
  - n=7 arch: base 161 / arm 183; p 0.00535; margin +1.37; ms/decision 3897 -> 6998
  - n=7 tuned: base 134 / arm 127; p 0.45702; margin -0.00; ms/decision 1954 -> 5194
- **peek2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin peek=2`: PROMOTE (provisional) — base 645 / arm 739 of 1024; only base 124, only arm 218, p 0.0 (Holm 0.0); discordant 33%; margin +1.94 [+1.40, +2.49]
  - n=6 arch: base 205 / arm 240; p 0.0; margin +3.75; ms/decision 2918 -> 2262
  - n=6 tuned: base 145 / arm 148; p 0.84238; margin -0.27; ms/decision 1696 -> 1135
  - n=7 arch: base 161 / arm 228; p 0.0; margin +4.91; ms/decision 3897 -> 3124
  - n=7 tuned: base 134 / arm 123; p 0.32448; margin -0.61; ms/decision 1954 -> 1310
- **mw05** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin mw=0.05`: NULL — base 645 / arm 670 of 1024; only base 63, only arm 88, p 0.05045 (Holm 0.35315); discordant 15%; margin +0.86 [+0.58, +1.14]
  - n=6 arch: base 205 / arm 209; p 0.59661; margin +0.68; ms/decision 2918 -> 2671
  - n=6 tuned: base 145 / arm 160; p 0.0357; margin +0.91; ms/decision 1696 -> 1608
  - n=7 arch: base 161 / arm 167; p 0.4408; margin +1.05; ms/decision 3897 -> 3680
  - n=7 tuned: base 134 / arm 134; p 1.0; margin +0.81; ms/decision 1954 -> 1870
- **punif** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin puct=1 netcands=0 policy=sp/uniform.policy.bin`: NULL — base 645 / arm 630 of 1024; only base 158, only arm 143, p 0.41974 (Holm 1.0); discordant 29%; margin +0.00 [-0.49, +0.50]
  - n=6 arch: base 205 / arm 207; p 0.89568; margin +0.51; ms/decision 2918 -> 3992
  - n=6 tuned: base 145 / arm 135; p 0.32613; margin -0.32; ms/decision 1696 -> 2780
  - n=7 arch: base 161 / arm 167; p 0.57643; margin +0.31; ms/decision 3897 -> 5076
  - n=7 tuned: base 134 / arm 121; p 0.17661; margin -0.49; ms/decision 1954 -> 3138
- **pr2** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin puct=1 netcands=0 policy=sp/r2p4.policy.bin`: NULL — base 645 / arm 650 of 1024; only base 153, only arm 158, p 0.82061 (Holm 1.0); discordant 30%; margin -0.18 [-0.70, +0.34]
  - n=6 arch: base 205 / arm 203; p 0.89908; margin -0.35; ms/decision 2918 -> 3937
  - n=6 tuned: base 145 / arm 155; p 0.32029; margin +0.15; ms/decision 1696 -> 2822
  - n=7 arch: base 161 / arm 162; p 1.0; margin -0.25; ms/decision 3897 -> 4931
  - n=7 tuned: base 134 / arm 130; p 0.74653; margin -0.28; ms/decision 1954 -> 3059
- **roots3** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin roots=3`: NULL — base 645 / arm 650 of 1024; only base 105, only arm 110, p 0.78508 (Holm 1.0); discordant 21%; margin +0.33 [-0.07, +0.74]
  - n=6 arch: base 205 / arm 205; p 1.0; margin +0.41; ms/decision 2918 -> 7617
  - n=6 tuned: base 145 / arm 145; p 1.0; margin +0.06; ms/decision 1696 -> 4587
  - n=7 arch: base 161 / arm 174; p 0.10479; margin +1.17; ms/decision 3897 -> 11138
  - n=7 tuned: base 134 / arm 126; p 0.35814; margin -0.31; ms/decision 1954 -> 5232
- **mw02** `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin mw=0.02`: NULL — base 645 / arm 664 of 1024; only base 60, only arm 79, p 0.12652 (Holm 0.6326); discordant 14%; margin +0.45 [+0.19, +0.71]
  - n=6 arch: base 205 / arm 209; p 0.57159; margin +0.22; ms/decision 2918 -> 2562
  - n=6 tuned: base 145 / arm 152; p 0.34889; margin +0.32; ms/decision 1696 -> 1548
  - n=7 arch: base 161 / arm 168; p 0.32401; margin +1.11; ms/decision 3897 -> 3617
  - n=7 tuned: base 134 / arm 135; p 1.0; margin +0.16; ms/decision 1954 -> 1866

## 2026-12-07T13:20:28Z gate bothR2d: NULL

**Note:** R2 policy + value at 3-5 seats

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/r2ft.value.bin policy=sp/r2p4.policy.bin puct=1 netcands=1`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R2d, 128 per cell, sizes 3,4,5, opponents arch,tuned
- pooled: base 645 / arm 660 of 768; only base 68, only arm 83, p 0.2545; margin -0.26 [-0.90, +0.38]
- why: no cell worse, no significant gain
  - n=3 arch: base 128 / arm 128; p 1.0; margin -1.08 [-2.48, +0.33]
  - n=3 tuned: base 98 / arm 101; p 0.7428; margin -1.32 [-3.10, +0.45]
  - n=4 arch: base 122 / arm 124; p 0.7539; margin +0.67 [-0.67, +2.02]
  - n=4 tuned: base 93 / arm 102; p 0.2327; margin +0.40 [-1.38, +2.18]
  - n=5 arch: base 115 / arm 107; p 0.1686; margin -0.45 [-2.04, +1.13]
  - n=5 tuned: base 89 / arm 98; p 0.1628; margin +0.23 [-1.18, +1.65]
- details: gate/bothR2d/gate.json

## 2026-12-07T12:30:47Z gate valR2c: NULL

**Note:** confirm R2 value net

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/r2ft.value.bin`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R2c, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 633 / arm 642 of 1024; only base 145, only arm 154, p 0.6437; margin +0.02 [-0.52, +0.56]
- why: no cell worse, no significant gain
  - n=6 arch: base 201 / arm 204; p 0.8099; margin +0.55 [-0.49, +1.59]
  - n=6 tuned: base 149 / arm 148; p 1.0; margin -0.34 [-1.46, +0.79]
  - n=7 arch: base 169 / arm 161; p 0.3891; margin -0.89 [-1.92, +0.13]
  - n=7 tuned: base 114 / arm 129; p 0.1239; margin +0.77 [-0.34, +1.88]
- details: gate/valR2c/gate.json

## 2026-12-07T11:28:11Z gate bothR2c: PROMOTE

**Note:** R2 policy + R2 value

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/r2ft.value.bin policy=sp/r2p4.policy.bin puct=1 netcands=1`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R2c, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 633 / arm 681 of 1024; only base 146, only arm 194, p 0.0107; margin +0.03 [-0.55, +0.61]
- why: pooled: only arm 194 vs only base 146 (p 0.0107), margin +0.03
  - n=6 arch: base 201 / arm 202; p 1.0; margin -0.04 [-1.11, +1.03]
  - n=6 tuned: base 149 / arm 173; p 0.025; margin +1.11 [-0.05, +2.28]
  - n=7 arch: base 169 / arm 174; p 0.6201; margin -1.08 [-2.20, +0.03]
  - n=7 tuned: base 114 / arm 132; p 0.0725; margin +0.13 [-1.13, +1.39]
- details: gate/bothR2c/gate.json

## 2026-12-07T10:12:35Z gate polR2c: NULL

**Note:** confirm R2 policy

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin policy=sp/r2p4.policy.bin puct=1 netcands=1`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R2c, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 633 / arm 666 of 1024; only base 132, only arm 165, p 0.0632; margin +0.09 [-0.46, +0.65]
- why: no cell worse, no significant gain
  - n=6 arch: base 201 / arm 199; p 0.905; margin +0.30 [-0.75, +1.34]
  - n=6 tuned: base 149 / arm 164; p 0.1053; margin +0.56 [-0.47, +1.60]
  - n=7 arch: base 169 / arm 173; p 0.7122; margin -0.76 [-1.83, +0.31]
  - n=7 tuned: base 114 / arm 130; p 0.1052; margin +0.28 [-0.98, +1.54]
- details: gate/polR2c/gate.json

## 2026-12-07T06:19:06Z gate polR2: PROMOTE

**Note:** R2 visits^4 policy

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin policy=sp/r2p4.policy.bin puct=1 netcands=1`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R2, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 627 / arm 675 of 1024; only base 132, only arm 180, p 0.0077; margin +0.58 [+0.05, +1.11]
- why: pooled: only arm 180 vs only base 132 (p 0.0077), margin +0.58
  - n=6 arch: base 192 / arm 201; p 0.3284; margin +1.02 [+0.07, +1.98]
  - n=6 tuned: base 138 / arm 149; p 0.2723; margin -0.02 [-1.11, +1.06]
  - n=7 arch: base 172 / arm 187; p 0.1284; margin +0.25 [-0.84, +1.33]
  - n=7 tuned: base 125 / arm 138; p 0.1711; margin +1.07 [-0.00, +2.14]
- details: gate/polR2/gate.json

## 2026-12-07T05:08:33Z gate valR2: PROMOTE

**Note:** net4 fine-tuned on R2 6-7p self-play

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/r2ft.value.bin`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-R2, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 627 / arm 647 of 1024; only base 140, only arm 160, p 0.2726; margin +0.68 [+0.16, +1.20]
- why: pooled: only arm 160 vs only base 140 (p 0.2726), margin +0.68
  - n=6 arch: base 192 / arm 193; p 1.0; margin +0.60 [-0.30, +1.50]
  - n=6 tuned: base 138 / arm 155; p 0.0929; margin +1.45 [+0.30, +2.59]
  - n=7 arch: base 172 / arm 174; p 0.9076; margin -0.10 [-1.18, +0.97]
  - n=7 tuned: base 125 / arm 125; p 1.0; margin +0.78 [-0.22, +1.78]
- details: gate/valR2/gate.json

## 2026-12-05T17:56:35Z gate polOH-big: NULL

**Note:** confirm one-hot policy at 6-7 seats on fresh deals

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin puct=1 netcands=1 policy=sp/f1oh.policy.bin`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-F1c, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 657 / arm 686 of 1024; only base 138, only arm 167, p 0.1087; margin -0.01 [-0.57, +0.56]
- why: no cell worse, no significant gain
  - n=6 arch: base 208 / arm 198; p 0.2451; margin -0.54 [-1.63, +0.56]
  - n=6 tuned: base 155 / arm 160; p 0.6445; margin +0.12 [-1.02, +1.27]
  - n=7 arch: base 175 / arm 178; p 0.8199; margin -0.89 [-1.89, +0.12]
  - n=7 tuned: base 119 / arm 150; p 0.0017; margin +1.27 [+0.03, +2.51]
- details: gate/polOH-big/gate.json

## 2026-12-05T16:43:22Z gate polP4-big: NULL

**Note:** confirm visits^4 policy at 6-7 seats on fresh deals

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin puct=1 netcands=1 policy=sp/f1p4.policy.bin`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-F1c, 256 per cell, sizes 6,7, opponents arch,tuned
- pooled: base 657 / arm 679 of 1024; only base 139, only arm 161, p 0.2253; margin -0.29 [-0.83, +0.26]
- why: no cell worse, no significant gain
  - n=6 arch: base 208 / arm 206; p 0.8974; margin -0.53 [-1.56, +0.51]
  - n=6 tuned: base 155 / arm 152; p 0.8284; margin -0.40 [-1.55, +0.75]
  - n=7 arch: base 175 / arm 183; p 0.3961; margin -0.66 [-1.71, +0.39]
  - n=7 tuned: base 119 / arm 138; p 0.053; margin +0.45 [-0.70, +1.59]
- details: gate/polP4-big/gate.json

## 2026-12-05T14:31:34Z gate polP4: PROMOTE

**Note:** F1 visits^4 policy as PUCT prior

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin policy=sp/f1p4.policy.bin puct=1 netcands=1`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-F1b, 128 per cell, sizes 3,5,7, opponents arch,tuned
- pooled: base 591 / arm 634 of 768; only base 60, only arm 103, p 0.0009; margin +0.64 [+0.05, +1.22]
- why: pooled: only arm 103 vs only base 60 (p 0.0009), margin +0.64
  - n=3 arch: base 128 / arm 128; p 1.0; margin +0.60 [-0.64, +1.84]
  - n=3 tuned: base 109 / arm 116; p 0.1671; margin +0.64 [-0.82, +2.10]
  - n=5 arch: base 117 / arm 113; p 0.4545; margin +0.06 [-1.24, +1.37]
  - n=5 tuned: base 94 / arm 99; p 0.5224; margin -0.10 [-1.55, +1.35]
  - n=7 arch: base 80 / arm 101; p 0.0015; margin +1.46 [-0.03, +2.96]
  - n=7 tuned: base 63 / arm 77; p 0.0595; margin +1.15 [-0.46, +2.76]
- details: gate/polP4/gate.json

## 2026-12-05T13:50:48Z gate valFT: NULL

**Note:** net4 fine-tuned on F1 outcomes

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=sp/f1ft.value.bin`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-F1b, 128 per cell, sizes 3,5,7, opponents arch,tuned
- pooled: base 591 / arm 595 of 768; only base 73, only arm 77, p 0.8066; margin -0.18 [-0.74, +0.38]
- why: no cell worse, no significant gain
  - n=3 arch: base 128 / arm 127; p 1.0; margin -0.59 [-1.72, +0.55]
  - n=3 tuned: base 109 / arm 101; p 0.2153; margin -0.10 [-1.67, +1.47]
  - n=5 arch: base 117 / arm 117; p 1.0; margin -0.58 [-1.80, +0.65]
  - n=5 tuned: base 94 / arm 97; p 0.7359; margin +0.35 [-1.02, +1.72]
  - n=7 arch: base 80 / arm 85; p 0.4731; margin +0.02 [-1.20, +1.23]
  - n=7 tuned: base 63 / arm 68; p 0.4869; margin -0.17 [-1.80, +1.45]
- details: gate/valFT/gate.json

## 2026-12-05T13:21:34Z gate polOH: NULL

**Note:** F1 one-hot policy as PUCT prior

- arm: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin policy=sp/f1oh.policy.bin puct=1 netcands=1`
- base: `iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin`
- deals: set G-F1b, 128 per cell, sizes 3,5,7, opponents arch,tuned
- pooled: base 591 / arm 613 of 768; only base 72, only arm 94, p 0.1028; margin +0.16 [-0.43, +0.75]
- why: no cell worse, no significant gain
  - n=3 arch: base 128 / arm 128; p 1.0; margin +0.45 [-0.67, +1.57]
  - n=3 tuned: base 109 / arm 114; p 0.4049; margin -0.05 [-1.75, +1.66]
  - n=5 arch: base 117 / arm 115; p 0.8145; margin -0.08 [-1.38, +1.22]
  - n=5 tuned: base 94 / arm 92; p 0.8804; margin -0.33 [-1.77, +1.12]
  - n=7 arch: base 80 / arm 90; p 0.1641; margin +1.45 [+0.08, +2.83]
  - n=7 tuned: base 63 / arm 74; p 0.1081; margin -0.51 [-2.16, +1.15]
- details: gate/polOH/gate.json

