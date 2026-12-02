# Water Boy Delivery website

Live site: https://www.elkgrovewaterboy.com (Vercel, deploys from `main`).

## Change a price
Edit the number in `prices.js`. That's the only place prices live. The pages, the checkout and the server (`api/`) all read it, so what a customer sees is what they're charged.

Then run `python build.py` so the static text on each page (and `pricing.md`, which AI search engines read) shows the new price. Pages also re-sync prices from `prices.js` in the browser, so a forgotten rebuild still shows the right number to visitors.

## Edit a page
Pages are built from `src/`:
- `src/pages/<name>.html`: one file per page. The comment at the top holds the title, description and settings.
- `src/partials/`: header, footer, menu and map, shared by every page.
- `assets/wb.css`, `assets/wb.js`: site styles and script. `assets/order.*`: checkout.
- `img/`: images, already sized and compressed (WebP).

Run `python build.py` after any edit. It writes the `.html` files in the root, plus `sitemap.xml`, `robots.txt`, `llms.txt` and `pricing.md`. Commit both the `src/` change and the built files.

## Server
`api/` holds the serverless functions (Vercel Hobby allows 12; there are 12). Shared code is in `lib/`. See `docs/API.md` for each endpoint and the environment variables. Run `node scripts/test-pricing.js` before deploying.

New environment variables to set in Vercel: `GHL_API_KEY` and `GHL_LOCATION_ID` (Water Boy's HighLevel sub-account) so form leads and orders reach the CRM. `GOOGLE_MAPS_API_KEY` is recommended for exact address pricing.
