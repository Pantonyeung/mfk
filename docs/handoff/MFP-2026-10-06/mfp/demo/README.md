# MFP Combo local demonstration

**LOCAL TEST / NOT DEPLOYED. This is a synthetic functional fixture, not a formal order. Hosting decision pending; friendly child/option history labels are not captured.**

The demonstration uses real ComboEditor, ordering domain and MfpComboHistorySelections from `57532e57997de6c3e00764b5a94fe98d7d6f8487`, with the existing combo-child-options.test.tsx fixture. Its explanatory cards are an artifact wrapper, not newly implemented product UI. No mock backend, formal quote/payment/order or print is connected.

Actual local interaction: select main Soy, keep addon Oat, save and reopen; independent options survive. Quantity 2 yields HK$122. Change quantity to 3 and save: options remain and total is HK$183, draft READY.

Price: HK$50 + main (group HK$2 + choice HK$1 + Soy HK$3) + addon (group HK$2 + choice HK$1 + Oat HK$2) = **HK$61 × quantity**. Each option surcharge occurs once. The child's ordinary standalone base is excluded.

![Saved and reopened, quantity two HK$122](images/01-saved-soy-oat-122.jpg)

![Independent addon Oat and current history/public binding limits](images/02-child-identity-and-gaps.jpg)

![Quantity three, options preserved, HK$183](images/03-edited-quantity-preserved-183.jpg)

These JPEGs are unmodified browser captures. [Offline HTML gallery](MFP_COMBO_LOCAL_DEMO.html) embeds their exact bytes and can be downloaded/opened locally. It contains no script, backend or local machine path. GitHub source hosting of this file is not product deployment; no local demo service was restarted to publish it.

Current history fixture visibly renders drink/soy and drink/oat IDs. Captured child/option friendly names do not exist. A read-only rendering improvement may separate/number child rows and show captured IDs/counts; complete friendly labels need separately captured quote-time fields. No current-menu lookup or repricing.

Default public main.tsx remains without an approved Admin reader/admission/doorbell caller. Neither no-APK host option is implemented. This evidence does not certify public checkout, formal money actions, offline full reload, Android process recovery or physical printing.

Compatibility: child identity uses the full pool/group/subPool/choice tuple; grouped child optionSelections remain nested. Per-set optionIds=[] is clear, while child optionSelections=[] permits configured defaults for omitted sets. Ordinary root-line options stay separate.
