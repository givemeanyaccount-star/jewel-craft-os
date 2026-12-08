# Navigation clean-up and New Sale customer placement

## 1. New Sale: customer first

- Move the Customer box (customer picker, "New Customer", order date and rate choice) to the top of the page, above "Add items".
- Wide screens: Customer sits at the top of the left side, then Add items and the bill lines. The right side keeps only the summary, old metal, advances and payment, so it gets shorter and checkout stays in view.
- Phone and tablet: Customer is the first thing on the page. The jump buttons at the bottom become "Customer", "Items" and "Payment".
- Nothing about how a sale is calculated, held or completed changes. F2, F4 and F8 stay as they are.

## 2. Replace the top "New" menu with a Dashboard button

- Remove the "+ New" drop-down from the top bar of every page. Each page already has its own button for that job (New Order, New Repair Receipt, New Purchase, New Quotation, New Item, New Customer), and New Sale is in the side menu and the phone bottom bar.
- In its place, show a clear "Dashboard" button on every page except the dashboard itself. Today it is only a small house icon, and it is hidden on phones.
- On the New Sale page it goes through the existing "unfinished bill" question, so a bill is never lost.
- The dashboard keeps its quick-start buttons (New sale, Purchase, Repair) as the place to start new work.

## 3. Other duplicate buttons found

Remove:

| Where | Button | Why it is a duplicate |
|---|---|---|
| Invoices | "New Sale" | New Sale is already in the side menu and bottom bar |
| Karigars | "Back to Repairs" | Repairs is one tap away in the side menu; the Dashboard button covers going back |
| Users & Permissions | its own "Home" and "Sign out" bar | This page will use the same top bar and side menu as every other page |
| Side menu | "POS / New Sale" label | Renamed to "New Sale" to match the page title |

Keep (each does something the menu cannot):

- "New ..." buttons on Orders, Repairs, Purchases, Quotations, Inventory, Customers, Suppliers and Karigars: they open the entry form on that page.
- "New sale" on the Counter page: the counter is where staff pick up or start bills.
- "Back" on bill, order, repair, item and customer detail pages: it returns to the list with the search and filters you had.
- Hold bill / Held bills on New Sale.

Already done earlier, no change needed: "Choose tags" is gone from Inventory and "Tag design" is gone from Print Tags.

## 4. Checks

- Open New Sale on a wide screen and on a phone: customer appears first, a customer can be picked, an item added, and the totals and Complete sale button behave as before.
- Open each menu page: no "+ New" in the top bar, the Dashboard button returns to the dashboard, and each page's own New button still opens its form.
- Leaving New Sale with an unfinished bill through the Dashboard button still asks before leaving.

## Technical details

- `src/pages/POS.tsx`: move the Customer `Card` from `#pos-payment` to the top of `#pos-items` with its own `id="pos-customer"`; update the phone jump bar to three targets. No state or calculation changes.
- `src/components/AppLayout.tsx`: delete `NewMenu` / `NEW_ACTIONS`; turn the Home icon into a labelled Dashboard button visible at all widths (icon-only on the narrowest phones).
- `src/pages/Invoices.tsx`, `src/pages/Karigars.tsx`: drop the redundant header buttons.
- `src/pages/RoleManagement.tsx`: wrap in `AppLayout` instead of its own header.
- `src/lib/navConfig.ts`: rename the label; update the nav test if it asserts the old label.
- Update `AGENTS.md` nav rule (no global New menu) and the navigation memory.
