# TheTechShop

**By Mubashir, For Azan**

A first-generation, demo-only tech storefront. Requires Python 3.10+ and a modern browser. No package installation, database, external storage, or payment provider is required.

```sh
TECHSHOP_MODE=demo python3 server.py
```

Open `http://localhost:8000`. Use `user / user` for the customer flow, `admin / admin` for store operations, or create a demo customer account. The storefront uses the selected Keycap logo. Open `/admin` for the dedicated dashboard. Each listed product has a permanent `/products/<id>` URL; admins can save an optional HTTPS reference URL and gallery URLs in the product editor.

### Windows PowerShell

From the repository folder, with Python 3.10+ installed:

```powershell
$env:TECHSHOP_MODE = 'demo'
py -3 .\server.py
```

Open <http://localhost:8000> in your browser. If `py` is unavailable but `python` works, use `python .\server.py`. Press **Ctrl+C** to stop the server. The default bind address is loopback only.

## Demo behavior

- The 10 sample listings, dates, ratings, prices, and stock are illustrative, not verified product data. Product artwork defaults to category placeholders; the admin can set HTTPS gallery URLs. The homepage keyboard image is illustrative.
- Checkout requires customer sign-in. It uses whole PKR, tax-inclusive prices, a flat Rs. 250 demo delivery fee for Pakistan, and demo-only Upfront, EMI, or COD. COD adds a separate Rs. 250 security fee. Upfront and EMI allow JazzCash, Easypaisa, HBL, or card as demo selections; the site never collects payment details or quotes installment terms. Nothing is charged or shipped; only use fake contact information.
- Orders consume stock on placement. Cancellation restores it. Staff can review incoming orders, confirm them into pending, record dispatch and delivery, or handle failed delivery. Customers see the status history and any tracking reference.
- Registered users, catalog changes, and orders are stored in an ignored local JSON file (`.demo-data.json`) after the first write. Set `TECHSHOP_DATA` to override the path. Sessions reset on restart. Bag and logo preferences live in the browser. Stop the server and remove the JSON file to reset the demo. Existing data files keep their saved catalog; resetting removes saved accounts, orders, and product changes as well.

Demo checkout accepts stackable `WELCOME10` (10% off merchandise) and `TECH500` (Rs. 500 off merchandise), once per code per order. The amount never reduces shipping. Signed-in customers can leave or edit one review per product. The admin Users panel manages registered customer profiles, password resets, suspension, and deletion; it never includes password hashes or bootstrap accounts. Deleted usernames remain reserved to protect existing order ownership.

## Verification

```sh
python3 -m unittest discover -s tests -v
node --check public/app.js
```

The integration test uses a temporary data file and checks role enforcement, signup, checkout price revalidation, duplicate-request handling, order transitions, inventory restoration, and product archiving.

## Hosted demo

The Vercel build serves the storefront and admin UI as static files and uses a Python function backed by PostgreSQL. Configure a **protected Preview** (Vercel Authentication) with these Preview environment variables:

- `DATABASE_URL`: the provider's pooled PostgreSQL URL with TLS enabled. Use a dedicated demo database and a database role allowed to create tables in its default schema.
- `DEMO_ADMIN_PASSWORD`: the password for the hosted `admin` account, matched exactly with no application-specific length requirement. Use a strong password for shared previews. If unset or empty, admin login is disabled; the storefront still works.

The first request initializes the demo table and creates the 10 starter products if the database is empty. It does not copy local JSON data. Updates and sessions persist across function instances and redeployments. The repository locks the demo state row for mutations, making this suitable for a small protected demo, not a production-scale store. The hosted backend refuses to run in the production environment.

### Filebase product photos

Keep `thetechshop-demo` private. In Vercel, set `FILEBASE_ACCESS_KEY_ID` and `FILEBASE_SECRET_ACCESS_KEY` as Preview-only sensitive variables using the S3 credentials from Filebase. Set `FILEBASE_BUCKET` only if the bucket name differs from `thetechshop-demo`. Redeploy after adding credentials.

Open `/admin` → **Products** → **Edit**. Upload the storefront cover under **Product Image** or additional photos under **Image Gallery**, then save the product. Use **Add Variants** for the guided variant form. Supported inputs are JPEG, PNG, and WebP up to 2 MiB. Files are resized and normalized before upload. Gallery paths are stored in PostgreSQL, and the protected preview serves images without making the bucket public. Removing a photo from a gallery does not delete it from Filebase; an upload abandoned before saving is also retained. For local uploads, install the optional dependencies with `python -m pip install -r requirements.txt`. The local server stores uploads in a `.media` folder alongside its JSON file instead of contacting Filebase. HTTPS image URLs work without those dependencies.

## Before a real launch

Keep the role and order rules on the server. Replace the single-process file repository with transactional database persistence and versioned migrations; replace demo credentials and in-memory sessions with production identity and rate-limited authentication. Import verified listings, agree on shipping/tax/returns policies, add provider integrations as needed, and validate backup/restore and deployment rollback. Do not publish this demo as a live store.

### Payment marks

Checkout uses payment brand marks for identification only: [JazzCash via dLocal](https://www.dlocal.com/payment-method/jazzcash-payment/), [Easypaisa via Seeklogo](https://seeklogo.com/vector-logo/343017/easypaisa), and [HBL via HBL](https://www.hbl.com/about-us/our-brand). The card symbol is generic. The marks do not imply a live merchant integration.
