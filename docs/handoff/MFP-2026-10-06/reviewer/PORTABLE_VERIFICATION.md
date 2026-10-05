# Portable handoff verification

The harness copies were rerun after adapting source/output paths. No assertions or business expectations were weakened, and no product file was edited. These checks verify that successors can execute the published artifacts; historical review counts remain separate.

| Published harness | Actual source SHA | Fresh handoff result |
|---|---|---|
| Customer nine-case portable repro | ce790390d7683180792f88f77fad2bc96e28b2d1 | Expected RED reproduced: 6 pass / 3 fail, exit1 |
| Same portable repro | b4ae57a86d187bd58427ef6d09e487464da316b5 | 9 pass / 0 fail |
| Complete Worker server projector | c2ac2a82c911df7b3a4d604d600195d9efd75e29 | 2 pass |
| Actual Admin catalog adapter/binding | 1d1fd2b2d6f789299cd096c799c5be89ef270026 | 8 pass |
| Actual Customer local persistence/controller | b17d874ee0d4dafa6515c582594cae917ec38aa5 | 3 pass |
| Unchanged pure Java vectors | 4ebc70dcc1f1bb74647440e5658d364611fe2c2e | Expected RED reproduced: 2 pass / 10 fail, exit1 |
| Unchanged pure Java vectors | b2b8be7c23998838f64bba221508cc79a71959d0 | 12 pass / 0 fail |
| Portable combined Chrome config/specs | b4ae57a86d187bd58427ef6d09e487464da316b5 | 3 pass / 0 fail |

Portable logs include actual source SHA headers. Original failure/fixed logs and original nine-case/Java/Python files remain byte-identical. The portable nine-case script differs only in source-root import and final source-SHA label. Browser import/output adaptation preserves the two actual-producer journeys and the independently executed SINGLE/max2 case. Its TypeScript fixture was emitted as an ES module through the source's existing TypeScript compiler.

The earlier combined Node34 and V2/V3 typechecks were not repeated solely for artifact publication; their exact-source results remain in the final review. Mounted MFP fixture source/assertions and original screenshots are preserved, but that mounted two-case workflow was not repeated during handoff packaging. Existing Room XML is original synthetic test evidence, not a new physical execution.

Generated browser outputs are local rerun artifacts and not represented as the original historical screenshot pixels. No live HTTP submission, formal host order, payment or deployment occurred.
