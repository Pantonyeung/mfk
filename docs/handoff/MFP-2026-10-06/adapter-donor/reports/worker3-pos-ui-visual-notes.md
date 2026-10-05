> Sanitized historical review snapshot. Findings and identities apply to the timestamps and source SHAs below.
> GitHub publication status and integration cautions are recorded in the handoff README.

# Worker3 bounded POS visual notes

The earlier public release inventory is preserved unchanged. Infrastructure investigation is stopped. No Cloudflare account API, deployment, login, transaction or other live business action was performed for this note.

Owner clarification: the old public POS UI is not an accepted visual target. These observations are concrete review risks, not a new release gate, and do not require preserving that old shell.

## Read-only public browser observation

Public URL: https://mfk-mfp-v3-acceptance.yeungyi88.workers.dev/
Previously observed public identity: `1ac9a1841090e978c2e936e61dcccf02088e05d2`.
Viewport: 1440 x 1000, full-page screenshot; no controls were clicked or fields entered.
Saved screenshot: `../evidence/public/public-pos-desktop.png`.

The browser visibly renders MoreFun POS, the left navigation and an unavailable-menu state: 菜單尚未接駁. Its visible explanation says the published store menu has not been obtained and ordering is unavailable. Technical and advanced diagnostic sections remain collapsed in the screenshot. This is a shell/data-binding observation, not evidence of formal Web ordering, payment or recovery.

No populated catalog, ComboEditor or order-detail screen is available on this read-only public landing. Therefore the public image does not provide a like-for-like comparison for the candidate's populated combo/history UI. Candidate screenshots were not present in the quickly inspected local review artifacts; Worker1's handoff records Chrome fixture results but supplies no screenshot location. No broad filesystem search or new UI fixture/build was attempted while the integrated candidate is pending.

## Concrete source risks to inspect on the integrated screenshots

Reviewed source candidate: PR #664 `b2b8be7c23998838f64bba221508cc79a71959d0`, base `4ebc70dcc1f1bb74647440e5658d364611fe2c2e`. This is the existing reviewed combo candidate, not a claimed final integrated night release.

1. **Combo footer density and scroll space.** `v3smt/src/ordering-workspace.tsx` adds a block of child option fieldsets for every selected PRODUCT child, while retaining the existing modal/header/scroll/footer layout. It also renders every preview issue as a footer span. Multiple children with several required option sets can increase both the scroll content and footer height. Check narrow mobile and Pad screenshots with several incomplete children: the Save/Join action should remain visible and the last option/note reachable. This is a source-derived risk, not a reproduced clipping bug.
2. **Raw identifiers in history.** `MfpComboHistorySelections` in `v3smt/src/order-operations-workspace.tsx` directly renders `child.productId ?? child.choiceId` and joined `optionIds`. Consequently the new history lines contain identifiers, not readable child/option labels. Long real IDs can reduce readability and crowd the narrow order-detail column. Check the integrated order-detail screenshot with realistic ID lengths. Any display improvement must retain frozen historical facts rather than look up today's catalog; this note does not choose a new schema or persistence design.
3. **Hierarchy after selecting several children.** New `.mfp-combo-child-options` sections are nested inside the existing pool/group fieldset, with product headings and option-set legends. The candidate has no CSS diff. Existing choice-grid styling is reused; screenshots should show clear separation between the main/addon child sections when product and set labels repeat. No broad navigation/brand/layout replacement is introduced by this combo diff itself.

No confirmed visual regression is claimed without the populated integrated candidate images. The pending Worker1 integrated candidate and Worker5 review should supply the next comparison evidence. No product code was changed, and the catalog adapter remains frozen.
