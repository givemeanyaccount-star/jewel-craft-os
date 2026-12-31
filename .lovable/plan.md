# Preserve fine-silver net weight

## Confirmed issue
The shared weight calculation currently multiplies purity `999` by `0.999`. For example, 100.000 g becomes 99.900 g. Inventory, old-metal intake, purchase intake, order receipt and weight-adjustment previews use this calculation.

## Required behaviour
- When Silver is marked **999 (fine silver)**, its fine weight equals its entered net weight, rounded to three decimals. For example, **100.000 g net = 100.000 g fine silver**.
- Keep gross-minus-stone net-weight calculation unchanged.
- Keep gold and custom/non-fine silver conversions unchanged.
- Do not change rates, taxes, discounts or existing posted bill amounts as part of this weight correction.

## Implementation
1. Correct the shared fine-weight calculation with an explicit fine-silver exception, without changing the rate-factor table globally.
2. Apply the same rule to inventory, purchases, old-metal advances/receipts, order issue/receive, imports and weight-adjustment calculations. Review tag, report and print paths to avoid applying another purity reduction.
3. Read the current Lovable Cloud weight-adjustment function and relevant constraints before changing any server rule. Match server calculations to the corrected rule while preserving permissions, approvals and audit history.
4. Inspect existing fine-silver records for reduced stored fine weights. Do not silently rewrite stock, old-metal receipts, posted bills or fiscal archives; report affected records separately for an authorised correction.
5. Update the weight-review guidance so it does not flag equal net/fine weights for fine silver as inconsistent.

## Verification
- Add regression tests: 100.000 g fine silver stays 100.000 g; decimal weights retain three-decimal precision; stone deduction still determines net weight; gold and custom silver retain their existing conversion.
- Check fine-silver entry and preview on desktop and phone, including an order and old-metal receipt.
- Verify printed/displayed weights and run the relevant tests and build checks.

## Technical details
Keep the weight-basis exception separate from `purityFactor`, `derivedRate` and `fineRateFromLine`, which also determine monetary rates. Update server-side calculations only after reading their live definitions. No new tables or columns are planned.
