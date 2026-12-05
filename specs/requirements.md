# Backend Track: Stock Balance API

*Test assignment for the Dionysos internship*

Build an HTTP API with four methods

## API Methods

| Method | Address | What it does |
|--------|---------|--------------|
| POST | `/products` | Creates a product: `sku` (unique stock-keeping code), `name`. The stock balance of a new product = 0 |
| GET | `/products` | List of products with stock balances |
| POST | `/products/{sku}/receive` | Receiving goods: `{"qty": 5}` increases the stock balance |
| POST | `/products/{sku}/ship` | Write-off (shipping): `{"qty": 3}` decreases the stock balance |

## Requirements

- Data is stored in a database (PostgreSQL) and is not lost after a restart.
- The stock balance never goes negative. If there is not enough of the product, return an error with a clear message and a 409 or 422 status code.
- Input validation: `qty` must be an integer greater than zero; a non-existent product returns 404; a duplicate `sku` returns an error.
- 2–3 automated tests: receiving, write-off, and an attempt to go below zero.
- Movement history: `GET /products/{sku}/history` — when and how much was received or written off.
- Runs via `docker compose up`.

# Frontend Track: Stock Balance Page

*Test assignment for the Dionysos internship*

## Sample response

```json
[
  {"sku": "A-100", "name": "Кружка белая", "qty": 12},
  {"sku": "B-200", "name": "Футболка M", "qty": 0}
]
```

(Product names: "White mug", "T-shirt M".)

## Requirements

- A product table: SKU, name, stock balance. Products with zero stock are clearly highlighted.
- Search by SKU or name.
- "Receive" and "Write off" buttons with a quantity field. The stock balance in the table updates immediately.

| Method | Address | What it does |
|--------|---------|--------------|
| POST | `/products/{sku}/receive` | Receiving goods: `{"qty": 5}` increases the stock balance |
| POST | `/products/{sku}/ship` | Write-off (shipping): `{"qty": 3}` decreases the stock balance |

- It must not be possible to write off more than what is in stock, or to enter 0, a negative number, or a fractional number. The user sees a clear message.
- The page should be convenient to use from a phone: warehouse workers use it from their phones.
- A form for adding a new product.