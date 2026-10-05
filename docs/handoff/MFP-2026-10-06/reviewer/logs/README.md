# Functional failure → fixed records

The original four logs and original nine-case script are byte-identical. The last JSON line in original client/combined logs has a **hardcoded ce790390 label** because the unchanged script was intentionally preserved. The table below states the actual Git HEAD independently checked for each run; do not assign that hardcoded label to the repaired source.

| File | Actual source SHA | Count |
|---|---|---|
| pr668-ce790390-6-pass-3-fail.log | ce790390d7683180792f88f77fad2bc96e28b2d1 | 6 pass / 3 fail |
| client-b15644c9-9-pass-0-fail.log | b15644c922194c2f0284ad251d804ede71e8a763 | 9 pass / 0 fail |
| combined-b4ae57a8-9-pass-0-fail.log | b4ae57a86d187bd58427ef6d09e487464da316b5 | 9 pass / 0 fail |
| server-c2ac2a82-2-pass-0-fail.log | c2ac2a82c911df7b3a4d604d600195d9efd75e29 | 2 pass / 0 fail |

Three original failures:
1. V2 restored edit charged the main option again: expected3440, actual3540.
2. Client reorder dropped grouped child selections and per-set empty clears.
3. Same-menu reorder repriced to3580 and generated one false price-change issue.

Fixed client and combined records show edit3440, retained mainA/addonB and optional[], reorder3440/issues0. These logs do not establish Jar UI entry or formal host admission.

Room XML retains actual test names/counts/timestamps but removes machine hostname and empty process streams. Browser facts retain synthetic saved lines, history/helper data and exact reviewed SHA; console URLs were removed. All are LOCAL FUNCTIONAL TEST / NOT DEPLOYED.

Portable validation logs, when present, are new checks of the handoff import/output adaptation. They do not replace the historical original logs or enlarge previous acceptance claims.
