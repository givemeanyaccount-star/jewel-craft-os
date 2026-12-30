# Gold/silver metal choices and silver purity

## Current state

- `src/lib/purity.ts` already has a shared gold/silver `METALS` list, but `ITEM_METALS` still includes diamond and other.
- Silver currently has two standard choices, 999 and 925. The shared `PuritySelect` adds custom purity only when the Settings toggle allows it, and some forms use separate hard-coded purity lists instead.
- Inventory, Purchases, Repairs, Imports and Tag Printing still contain their own metal or purity lists, so changing only the shared selector would not cover every applicable screen.

## Changes

### 1. Make one shared set of option rules

- Update `src/lib/purity.ts` so all new-entry metal choices are only **Gold** and **Silver**, including `ITEM_METALS`.
- Make **999 (fine silver)** the only standard silver purity and the default whenever Silver is selected. Add a shared default-purity helper so every form uses the same Gold/Silver defaults.
- Keep the existing 925 factor and label in the calculation helpers for old records, but remove 925 from new silver-purity choices.
- Update `PuritySelect` so Silver shows **999 (fine silver)** and **Custom purity…** only. Custom purity will always be available for Silver; the existing Settings switch continues to control custom purity for Gold. Do not show a separate sterling-silver or purity-percentage menu item for Silver.
- Preserve an already-saved non-standard value when reopening an existing record, rather than clearing or rewriting it.

### 2. Apply the rules to every applicable screen

Replace hard-coded lists and metal-change handlers with the shared constants, default helper and `PuritySelect` where appropriate:

- **Inventory:** new-item metal and purity fields, plus metal/purity filters.
- **Purchases:** purchase-item lines and the old-metal purchase form; choosing Silver resets purity to fine silver.
- **Orders:** order-item entry and editing through `OrderLineFields`.
- **New Sale / Old Metal:** the shared `OldGoldForm`, including order advances and old-metal receipts.
- **Repairs:** repair-item metal and purity fields.
- **Tag Printing and Live Stock Report:** metal and purity filters offer only the current Gold/Silver choices; existing records are not deleted or hidden from the unfiltered results.
- **Metal Rates and Daily Rate Dialog:** new manual silver-rate entry is based on fine silver 999 only, with no new 925 entry field.
- **Bring over old records:** stock import accepts only Gold/Silver as metals, and manually entered past bills use the same metal/default-purity rules. Existing imported records remain unchanged.
- **Settings:** update the explanatory text so it accurately describes the silver choices and the custom-purity behavior.

No database enum change or data rewrite is needed. Diamond, platinum, other metals and 925 silver values already stored on historical records remain readable on bills, reports and detail pages; unrelated uses of words such as “other” for payment methods or document types are not changed.

## Technical details

- Centralize the allowed metal list, silver purity list and default purity in `src/lib/purity.ts` rather than adding more page-level arrays.
- Reuse the existing custom-purity parsing, fine-weight factors and rate calculations; this request changes choices and defaults, not pricing or tax formulas.
- Keep the FENEGOSIDA rate synchronization and historical rate records compatible with existing 925 data; only the new manual rate-entry choices are narrowed.

## Verification

- Update `src/test/purityRates.test.ts` and `src/test/puritySelect.test.tsx` for the exact new lists, fine-silver default, always-available silver custom entry, and retained historical 925 calculations.
- Add or update focused tests for shared metal lists and metal-switch defaults, including an existing custom or 925 value remaining displayable.
- Run the focused tests, the full test suite and the build.
- Check representative desktop and phone flows in the running app: new inventory item, order item, old-metal entry, purchase, repair, tag/stock filters and metal rates. Confirm only Gold/Silver appear, Silver defaults to 999, custom purity opens and saves correctly, and no existing records are modified.
