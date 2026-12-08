# Inventory navigation redesign

## Goal

Make **Stock → Inventory** faster to scan and operate: a compact scrollable list by default, optional photo tiles, clearer filters and consistent access to item actions on desktop, tablet and phone.

## Changes

### 1. List-first item browsing
- Replace the default tile grid with a responsive list.
- On wider screens, use a compact table with a sticky header and aligned columns for item/code, category, metal/purity, gross/net/fine weight, making charge, location and status.
- Show the item name with SKU and old record number together; right-align weights and money for easy comparison.
- On phones, use compact single-column rows rather than a wide horizontal table. Keep name, code, status, metal/purity and net weight visible, with other details available by opening the item.
- Open Item Details by selecting the item name or row. Place **Edit**, **Print tag** and **Adjust weight** in a consistent row action menu, while retaining existing permission and stock-status restrictions.
- Keep **New Item** as the clear primary action.

### 2. Flexible list and photo views
- Add a **List / Tiles** switch beside the results controls.
- Default to List and remember the choice on the device.
- Preserve the photo-focused tile option using the same search, filters, sorting and item actions as the list.
- Add a gram/tola display toggle for weights without changing stored values or calculations.

### 3. Faster search and filtering
- Keep search and QR scanning prominent in a compact toolbar.
- Continue matching name, SKU, old record number, QR and barcode; put exact code matches first.
- Provide quick status choices for **In stock**, **Reserved** and **All**, with category, metal and location filters grouped under a clear **Filters** control on smaller screens.
- Show active filters with a one-tap **Clear filters** action.
- Add useful sorting: newest, item code, name and net weight.
- Preserve search/filter state in the page URL so returning from Item Details restores the same working view.

### 4. Clearer results and bulk navigation
- Retain the item count, estimated value, net weight and fine weight summary, visually connected to the filtered results.
- Add a result-range control with 50/100 items per page instead of presenting every row at once.
- Load the full accessible inventory in batches so filtering and totals are not silently limited to the latest 500 records; keep an explicit loading/error state.
- Remove **Choose tags…** from Inventory; the sidebar’s **Print Tags** page remains the full batch-printing workflow, while Inventory keeps its direct **Print [n] tags** shortcut for filtered results.
- Remove the duplicate **Tag design** button from the Print Tags page header. The sidebar’s **Tag Designer** link will continue opening the designer directly.

### 5. Professional, accessible presentation
- Use the existing semantic design tokens, subtle row separation, clear status badges and consistent spacing rather than adding more cards.
- Keep phone controls touch-friendly, keyboard focus visible and important actions reachable without horizontal scrolling.
- Keep loading, empty and error states specific and useful.

## Technical notes

- Main work: `src/pages/Inventory.tsx`, with small reusable helpers/components only where they reduce complexity.
- Reuse the existing item dialog, Item Details, tag-printing and weight-adjustment workflows.
- No schema, pricing, stock-weight, permission or tag-template changes.
- Add focused tests for exact-code ordering, filtering, sorting and list pagination rules.

## Verification

- Run the relevant tests and typecheck; inspect the preview build log.
- Browser-check desktop/tablet and phone layouts, list/tile persistence, search/QR, filters, sorting, pagination and return-from-details behavior.
- Exercise New Item/Edit navigation, tag printing entry and weight-adjustment entry without posting unnecessary live stock changes.
