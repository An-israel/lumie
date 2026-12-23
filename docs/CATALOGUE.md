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

The current catalogue is `Lumie-catalogue-2-preorder.zip` (158 products from the
owner's sourcing sheet of 23 Dec 2026, at its "Suggested Lumie price"). It
holds `catalogue.json` and the product photos. The photos are **not** in this
repository, which is public.

Each product in the file has a pre-order price (`price_naira`, from your
sourcing sheet) and a price from launch day (`launch_price_naira`, 22–26%
higher, ending in 499 or 999). You can change either in Admin › Products.

0. To start from an empty shop: Admin → Products → **Remove all products**
   (type REMOVE). Products in past orders are kept out of sight, not
   deleted, so order history stays complete.
1. Sign in as the owner. Go to Admin → Products → **Import products**.
2. Choose the zip and set the starting stock for each new product. Leave
   both boxes ticked:
   - **Publish products that are ready**: every product with a price, a
     photo and no placeholder text goes live. Products without a photo stay
     hidden and are listed at the end.
   - **Hide every product that isn't in this file**: the earlier catalogue
     is unpublished. Nothing is deleted.
3. Press **Import products** and keep the page open until it says Done.
4. Running it again is safe. It updates the products that are already there
   and keeps the prices you changed, unless you tick "Also reset prices".

Each product's supplier link, source price and sourcing notes (second market
price, the most you can pay a supplier for about 25% margin, minimum order)
go into `product_sources`. Staff can see them; visitors cannot.

## Publishing

A product can be published once it has a price, at least one photo and no
placeholder text (`[NEED FACT…]`, "to be checked", "supplier's figure", TBC).
Runtime per speed and what's in the box are optional: add them in the
product editor and they appear on the product page.

## Photo permission

The imported photos are supplier photos, restyled on Lumie backgrounds. They
are still the supplier's photos. Each imported product starts as "Supplier's
photos, permission not yet confirmed", and the launch checklist counts these
products until you either:

- get the supplier's permission and choose "I have their permission", or
- replace the photos with your own and choose "My own photos".

## What still needs you

- **Photos for 40 products.** The sourcing sheet has no photo for them
  (mostly the Alibaba items), so they import hidden. Add photos in the
  product editor, then press Publish.
- **Stock.** It is whatever number you entered at import. Count the real stock.
- **Facts.** Runtime per speed and what's in the box, once you have the
  products in hand.
