# DukaanDost

[![CI](https://github.com/Prathmesh2492004/DukaanDost/actions/workflows/ci.yml/badge.svg)](https://github.com/Prathmesh2492004/DukaanDost/actions/workflows/ci.yml)

**Billing, stock and udhaar (khata) management for small kirana shops, with built-in demand forecasting.**

Built with **React + Tailwind CSS** on the frontend and **Node.js + Express + MySQL (Sequelize)** on the backend, with JWT login.

My neighbourhood kirana uncle still runs his shop with a calculator, a register for udhaar and a lot
of memory. He knows *roughly* what sells, but he regularly runs out of Amul milk on Sunday mornings
and has ₹2,000 worth of dry fruit boxes sitting since Diwali. Most billing software is either too
complicated or doesn't handle the khata book at all.

DukaanDost is my attempt at something he could actually use: one screen to make a bill, one place to
see who owes what, and a page that tells him **what to order this week and how much**.

![Dashboard](docs/screenshots/dashboard.png)

---

## Features

> **Almost everything runs on its own.** The owner bills; the app watches stock, expiry, udhaar
> and money, prepares purchase orders, and raises an alert when something needs a human.

**Barcodes**
- Scan with a **USB barcode gun** (it types into the search box) or the **laptop / phone camera** (EAN-13, EAN-8, UPC, Code 128, QR)
- **Unknown barcode? It looks it up online** (Open Food Facts) and fills in the name and category, so adding a new product takes one price
- Every product gets a barcode automatically: items without one (loose sugar, dal) get an internal **EAN-13 with a valid check digit**
- **Print barcode stickers** with name and price for loose items
- **Quick Scan** page: scan anything on the shelf to see its price, stock, margin and last sale, and fix the count on the spot

**Billing (POS)**
- Search by name or scan a barcode, and the product lands in the cart (F2 jumps back to search)
- Cash / UPI / Card / Udhaar, discount, and a "return ₹X change" helper
- GST-inclusive pricing (like MRP), a proper tax invoice with the CGST/SGST split, print-ready
- Cancel a bill and the stock is put back automatically
- **Send the bill on WhatsApp** to the customer (digital bill, no paper)
- Row locking inside a DB transaction, so two counters can't sell the last packet twice

**Stock**
- Products with cost price, selling price, GST slab, unit (pcs / kg / litre...) and a low-stock level
- Purchases from suppliers increase stock and update the cost price
- Every stock change is logged (sale, purchase, manual correction, cancelled bill)

**Automation (runs daily on its own, see the Automation page)**

| Job | What it does |
|---|---|
| Smart low-stock levels | Recalculates every product's alert level from how fast it actually sells and the supplier's delivery time |
| Low stock alert | Daily list of what's running low, **plus an instant alert the moment a bill empties a shelf** |
| Draft purchase orders | Works out what to order and how much, **grouped by supplier**. One tap sends it on WhatsApp; "Goods arrived" turns it into stock |
| Expiry check | Tracks expiry dates per delivery and warns before stock expires (works out what's still on the shelf first-in-first-out) |
| Udhaar follow-up | Finds customers who haven't paid in N days and prepares a WhatsApp reminder for each |
| Monthly expenses | Adds rent, salary, electricity etc. on their day of the month |
| Database backup | Full JSON backup every day, keeps the last 14 |
| Closing summary | Sales, profit, payment split and udhaar given, at closing time |

Shop computers get switched off, so the scheduler uses **catch-up scheduling**: it checks every
10 minutes, and any job that was due but hasn't run today runs right away. Every run is logged.
All alerts show up under a **bell icon with an unread count**, and the most urgent ones on the dashboard.

**Customers & Khata**
- Udhaar bills go straight into the customer's ledger with a running balance
- Record payments, partial payments and advances
- One-click **WhatsApp reminder** with a polite Hinglish message and the exact amount due

**Money**
- Expenses (rent, electricity, salary...) so profit is real profit
- Reports for any date range: sales, cost of goods, gross and net profit, GST summary by slab,
  payment-mode split, top products, category margins, CSV export

**Smart Insights** (the data science part)
- A 7-day **demand forecast** for every product using damped-trend Holt exponential smoothing
  with day-of-week seasonality (weekends really are busier)
- **Days of stock left** and a **suggested order quantity** that accounts for supplier lead time
- Forecast accuracy is checked honestly with a **backtest** (hide last week, predict it, report WAPE)
- **Dead stock** detection, showing how much money is stuck in it
- **ABC (Pareto) analysis** of products by revenue
- Busiest hours and weekday patterns

**Users, roles & permissions**
- Users stored in MySQL with **bcrypt-hashed passwords**, **JWT** login
- Two roles: **Owner** (everything) and **Staff** (only what the owner allows)
- New staff start with just the counter basics: **make bills, look up products/prices, add customers**.
  Everything else is a separate permission the owner can switch on per person:

| Permission | Staff default |
|---|---|
| Make bills | ✅ |
| Look up products, prices and stock | ✅ |
| Add new customers | ✅ |
| Give discounts and change prices on a bill | ❌ |
| Make udhaar (credit) bills | ❌ |
| See all bills (otherwise only their own, today) | ❌ |
| Cancel bills | ❌ |
| See udhaar balances and record payments | ❌ |
| Add, edit and remove products, print labels | ❌ |
| Correct stock counts | ❌ |
| Stock in, purchase orders and suppliers | ❌ |
| Expenses | ❌ |
| Dashboard figures, reports and insights | ❌ |

- Settings, staff accounts, automation and backups are **owner-only** and can't be handed out
- Enforced **on the server for every API route**, not just hidden in the UI; e.g. a staff member who can't
  change prices gets the product's real price even if a modified request sends another one
- Staff never receive **cost prices** (the shop's margin) or other customers' balances from the API
- Alerts only go to people who can act on them (stock alerts to whoever handles stock, money summaries to the owner)
- Permission changes and disabled accounts take effect on the very next request, no re-login needed
- Rate-limited login, Helmet security headers, CORS restricted to the frontend

| Billing screen | Invoice |
|---|---|
| ![POS](docs/screenshots/pos.png) | ![Invoice](docs/screenshots/invoice.png) |

| Smart Insights | Automation |
|---|---|
| ![Insights](docs/screenshots/insights.png) | ![Automation](docs/screenshots/automation.png) |

| Camera scanning | Unknown barcode → quick add |
|---|---|
| ![Camera](docs/screenshots/camera.png) | ![Quick add](docs/screenshots/quickadd.png) |

| Quick Scan | Barcode labels |
|---|---|
| ![Scan](docs/screenshots/scan.png) | ![Labels](docs/screenshots/labels.png) |

---

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Vite, React Router, Tailwind CSS, Recharts, Axios, lucide-react icons, html5-qrcode (camera scanning), JsBarcode (labels) |
| Backend | Node.js, Express 5, REST API |
| Database | MySQL with Sequelize ORM (models, associations, transactions, row locks) |
| Auth | JWT, bcrypt, role-based access (owner / staff) |
| Forecasting | Holt's linear smoothing + weekday factors, written from scratch in JavaScript |
| Automation | node-cron with catch-up scheduling, job run log, in-app notifications |
| Barcode lookup | Open Food Facts API (free, no key) |
| Testing | Jest + Supertest (58 API and unit tests, incl. a full permission test suite), run on SQLite and MySQL 8.4 in GitHub Actions CI |

---

## Getting started

### 1. What you need
- **Node.js 18+**
- **MySQL 8** (or MariaDB) running locally. On Windows, the MySQL Installer or XAMPP both work.

### 2. Install

```bash
git clone https://github.com/Prathmesh2492004/DukaanDost.git
cd DukaanDost
npm run install-all
```

### 3. Configure the database

Copy `server/.env.example` to `server/.env` and fill in your MySQL username and password:

```env
DB_HOST=localhost
DB_PORT=3306
DB_NAME=dukaandost
DB_USER=root
DB_PASSWORD=your_mysql_password
JWT_SECRET=any-long-random-string
```

You don't need to create the database yourself. The server creates `dukaandost` and all tables on first run.

### 4. Load the demo shop (optional, but recommended)

```bash
npm run seed
```

This creates a believable kirana store with 40 products, 15 customers and about 4 months of bills
(~6,000), so every screen has data to show.

### 5. Run

```bash
npm run dev
```

- Frontend: **http://localhost:5173**
- API: http://localhost:5000

Demo logins (after seeding):

| Role | Email | Password |
|---|---|---|
| Owner | `demo@dukaandost.in` | `demo1234` |
| Staff | `raju@dukaandost.in` | `demo1234` |

Without demo data, the login page will ask you to create the owner account.

### Run the tests

```bash
npm test
```

The tests use an in-memory SQLite database, so they don't touch your MySQL data. To run the same tests on
real MySQL (as CI does, which also exercises the row locking used for billing), point them at an empty
database: `TEST_DB=mysql DB_NAME=dukaandost_test npm test --prefix server` with your `DB_*` settings.

CI (GitHub Actions) runs the API tests on both SQLite and MySQL 8.4 and builds the React app on every push.

### Production build

```bash
npm run build   # builds the React app into client/dist
npm start       # Express serves the API and the built app on port 5000
```

---

## Project structure

```
DukaanDost/
├── package.json              # root scripts: install-all, dev, seed, test, build
├── server/
│   ├── .env.example
│   ├── src/
│   │   ├── server.js         # creates the DB if needed, syncs tables, starts Express
│   │   ├── app.js            # middleware + routes
│   │   ├── seed.js           # demo shop generator
│   │   ├── config/           # env + Sequelize connection
│   │   ├── models/           # User, Product, Sale, SaleItem, Customer, KhataEntry, ...
│   │   ├── middleware/       # JWT auth, role check, error handler
│   │   ├── routes/           # auth, users, products, sales, customers, suppliers,
│   │   │                     # expenses, reports, insights, dashboard, settings
│   │   ├── services/
│   │   │   ├── automation.js    # all daily jobs + catch-up runner
│   │   │   ├── scheduler.js     # node-cron
│   │   │   ├── barcode.js       # EAN-13, internal codes, Open Food Facts lookup
│   │   │   ├── notify.js        # de-duplicated alerts
│   │   │   ├── purchaseService.js
│   │   │   ├── saleService.js   # billing rules: stock check, GST, khata, invoice numbers
│   │   │   ├── khataService.js
│   │   │   └── analytics.js     # forecasting, backtest, ABC, patterns
│   │   └── utils/
│   └── tests/                # Jest + Supertest
└── client/
    ├── src/
    │   ├── App.jsx           # routes
    │   ├── context/          # AuthContext (login state, JWT in localStorage)
    │   ├── lib/              # axios instance, useApi hook, formatters
    │   ├── components/       # Layout/sidebar, StatCard, Modal, badges...
    │   └── pages/            # Dashboard, Billing, Invoice, Products, Customers, Insights...
    └── tailwind.config.js
```

### Database tables

`users`, `settings`, `products`, `stock_movements`, `customers`, `sales`, `sale_items`,
`khata_entries`, `suppliers`, `purchases`, `purchase_items`, `expenses`, `purchase_orders`,
`purchase_order_items`, `notifications`, `recurring_expenses`, `job_runs`

New columns added in later versions are added automatically on start-up, so an older database keeps working.

---

## API overview

All routes are under `/api`. Everything except `/api/auth/*` needs an `Authorization: Bearer <token>` header.

| Method | Route | What it does |
|---|---|---|
| POST | `/auth/setup` | create the first (owner) account |
| POST | `/auth/login` | log in, returns a JWT |
| GET | `/auth/me` | current user |
| GET/POST/PATCH | `/users` | list / add / disable staff, set their permissions (owner only) |
| GET | `/users/permissions` | the list of permissions and staff defaults |
| GET/POST/PUT/DELETE | `/products` | products CRUD, `/products/search?q=` for billing |
| POST | `/products/:id/adjust` | stock correction |
| POST | `/sales` | checkout a bill |
| GET | `/sales`, `/sales/:id` | bill list and invoice with GST split |
| POST | `/sales/:id/void` | cancel a bill |
| GET | `/products/barcode/:code` | scan lookup: product + stock status, or an online suggestion if unknown |
| POST | `/products/generate-barcodes` | create barcodes for products that don't have one |
| GET/PUT | `/orders`, `/orders/:id` | purchase orders (auto and manual) |
| POST | `/orders/generate`, `/orders/:id/send`, `/orders/:id/receive` | make orders now, WhatsApp to supplier, receive into stock |
| GET/POST | `/notifications`, `/notifications/read-all` | alerts |
| GET/POST | `/automation`, `/automation/run/:job`, `/automation/run-all` | job status, run a job now (owner) |
| GET | `/automation/reminders`, `/automation/expiring` | udhaar reminders, expiring batches |
| GET/POST/PUT/DELETE | `/automation/recurring` | monthly expenses |
| GET | `/automation/backups` | list / download backups (owner) |
| GET/POST/PUT | `/customers` | customers with balance; `/customers/:id` has the ledger |
| POST | `/customers/:id/khata` | record payment / udhaar |
| GET/POST | `/suppliers`, `/purchases` | suppliers and stock-in |
| GET/POST/DELETE | `/expenses` | monthly expenses |
| GET | `/reports`, `/reports/export.csv` | P&L, GST summary, CSV |
| GET | `/insights` | forecast, reorder plan, ABC, patterns |
| GET | `/dashboard` | numbers for the home screen |

---

## How the forecast works

1. For each product, build a daily sales series for the last 8 weeks (quiet days filled with 0).
2. Run Holt's exponential smoothing with a *damped* trend, so one good week doesn't make it predict
   endless growth.
3. Multiply by a weekday factor (how busy Sunday is compared to an average day), pulled towards 1
   so one crazy day doesn't distort everything.
4. Days left = stock / expected daily sales.
   Order qty = expected daily sales x (supplier lead time + days of cover) - current stock.
5. To keep myself honest, the last week is hidden, predicted from the weeks before, and the error
   (WAPE on weekly totals) is shown on the page. On the demo data it's around 20-25%, which is
   about what you can expect from small, noisy shop data.

I tried a few smoothing parameters against a plain 4-week average. Lower alpha (slower reaction)
worked best, because a kirana's daily numbers are mostly noise.

## A few design decisions

- **Prices are GST inclusive.** That's how shopkeepers think (MRP). Tax is pulled out of the price
  for the invoice and reports. Cost price is the supplier bill amount incl. GST, and profit is
  calculated with GST removed from both sides.
- **Billing logic lives in `services/saleService.js`**, not in the route. That made it easy to test
  and let the seed script create thousands of realistic bills through exactly the same code.
- **Old bills never change.** Sale items store the product name and price at the time of sale,
  and products are soft-deleted.
- **Money columns are `DECIMAL`**, not floats, in MySQL.

## What can't be fully automatic (yet)

- **WhatsApp messages open pre-written, but you tap Send.** Sending on its own needs the paid
  WhatsApp Business API, which a small shop usually doesn't have.
- **Online barcode lookup** knows most packaged food and drinks, but not every Indian brand; for
  those you type the name once.

## What I'd add next

- WhatsApp Business API, so reminders and orders go out without a tap
- Hindi / Marathi interface
- Thermal printer (58mm) layout
- Deploy (Render + a managed MySQL) so the owner can check sales from his phone

---

Made by **Prathmesh Bhilegaonkar**:
[GitHub](https://github.com/Prathmesh2492004) · [LinkedIn](https://linkedin.com/in/prathmesh-bhilegaonkar-297ba9233)
