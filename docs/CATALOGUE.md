# Product catalogue

The shop sells many products in four types: table fans, handheld and neck
fans, standing and solar fans, and lamps and power banks.

## Changing a price

Admin → Products. Every product has a price box. Type the new price in naira
and press **Save price**: the site shows it at once, and checkout uses it for
new orders. Only the owner can change prices (the database refuses anyone
else), and every change is in the audit log.

For the name, description, photos, type, order in the shop, hiding a product
or the table-fan details, open the product.

## Importing the catalogue file

`Lumie-catalogue.zip` holds `catalogue.json` and the product photos. The photos
are **not** in this repository, which is public.

1. Sign in as the owner. Go to Admin → Products → **Import products**.
2. Choose the zip, set the starting stock for each new product, press
   **Import products**, and keep the page open until it says Done. It takes
   a few minutes: it uploads about 400 photos to Supabase Storage
   (`media/products/<product>/`) and then creates the products.
3. Running it again is safe. It updates the products that are already there
   and keeps the prices you changed, unless you tick "Also reset prices".

Each product's supplier link and supplier price go into `product_sources`.
Staff can see them; visitors cannot.

## Photo permission

The imported photos are supplier photos, restyled on Lumie backgrounds. They
are still the supplier's photos. Each imported product starts as "Supplier's
photos, permission not yet confirmed", and the launch checklist counts these
products until you either:

- get the supplier's permission and choose "I have their permission", or
- replace the photos with your own and choose "My own photos".

## What still needs you

- **Prices.** These are suggested prices: supplier price plus 30% for shipping
  plus a 40% margin, rounded up to ₦500. The 30% and 40% are placeholders until
  you give the real shipping cost and margin.
- **Stock.** It is whatever number you entered at import. Count the real stock.
- **Specs.** The "From the supplier's listing (to be checked)" lines in each
  description are the supplier's claims. Check them against the product you
  receive, then edit or remove them.
