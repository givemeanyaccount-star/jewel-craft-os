# Dashboard: compact activity, market news, live rates and trending designs

## What changes on the dashboard

```text
Quick actions            | Today strip | Needs attention
-----------------------------------------------------------
Rates (Nepal + world + USD/NPR)     | Rate trend chart
-----------------------------------------------------------
Shop cards (credit, repairs, orders, quotations ...)
-----------------------------------------------------------
Sales volume chart  | Market news        | Trending designs
-----------------------------------------------------------
Recent activity  (one slim line, opens a pop-up)
```

### 1. Recent invoices and purchases
- The large list is replaced by one slim line: "Recent activity", the latest entry and a count.
- Tapping it opens a pop-up with the full list and the same All / Sales / Purchases / Old metal filters, each row still opening its bill. "View all" stays inside the pop-up.

### 2. Live rates
- A quiet row under the Nepal rate cards: world gold and silver price per ounce in US dollars, the US dollar to Nepali rupee rate, and the time each was last updated.
- Nepal's daily rate stays the official figure used for billing. The world figures are for reference only and never change a bill.
- Refreshes when the dashboard is opened if the saved figures are older than about 15 minutes; shows the last saved figures with their time if the source is unreachable.

### 3. Market news
- A plain list of 5 to 6 recent headlines about gold, silver and bullion (Nepal and world): headline, source name, how long ago. Each opens the article in a new tab.
- No pictures, no scrolling ticker, no colour blocks; small type in the same card style as the rest of the dashboard.

### 4. Trending designs
- A row of 4 to 6 jewellery trend articles from the web: a small picture, headline and source, opening in a new tab.
- Pictures are muted thumbnails of equal size; an article without a usable picture shows as text only.

### Behaviour shared by news and designs
- Refreshed a few times a day and saved, so the dashboard opens instantly and every staff member sees the same list.
- A small "Refresh" control for managers; a quiet "Could not update" note instead of an error if the web source fails.
- Each block can be collapsed, and the choice is remembered on that device.

## One thing needed from you
News and trend articles come from a web search service (Firecrawl). When building starts you will see a card to connect it; searches use a small amount of workspace credits, which is why results are saved and refreshed only a few times a day.

## Checks
- Dashboard on wide screen and phone: no sideways scrolling, activity pop-up opens and filters work.
- News and design links open in a new tab; a failed refresh keeps the previous list.
- World price row shows a time stamp and does not affect New Sale rates.

## Technical details
- New table `market_feed` (kind: news | design | spot, payload, fetched_at) readable by signed-in staff, written only by the backend function.
- New backend function `market-feed`: checks the caller's session, returns cached rows, and refreshes when stale (news/designs about every 6 hours, spot prices about every 15 minutes). Manual refresh limited to users with dashboard/report permission.
- News and designs: Firecrawl search (news source with a recent-time filter; trend query with image results), keeping only title, link, source, date and thumbnail link.
- World prices and USD/NPR: a public price feed and Nepal Rastra Bank's published exchange rate; the first build step confirms both respond from the backend, otherwise the same search service is used as fallback.
- `ActivityLog` becomes a slim trigger plus a dialog; new `MarketNews`, `TrendingDesigns` and `WorldRates` dashboard components using existing card tokens only.
- External links use `target="_blank" rel="noopener noreferrer"`; thumbnails load lazily with a text fallback.
