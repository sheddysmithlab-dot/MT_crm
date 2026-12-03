# Accounts ↔ Inventory — Connection & Data Flow

Malwa CRM me **Accounts** (kharid, bechna, voucher, GST, supplier/customer ledger) aur **Inventory** (stock list, movements, categories) alag modules dikhate hain, lekin data **ek hi chain** se juda hai: har stock **IN/OUT** ek accounts document se aata hai, aur accounts save karte waqt inventory update hoti hai.

> **Architecture:** React UI → `dbOperations` (Dexie / IndexedDB) → FastAPI `/api/resources/{table}` → Hostinger MySQL (`crm_*` tables). Cross-module logic **frontend (JavaScript)** me hai — backend generic CRUD hai, stock rules server pe enforce nahi hote.

---

## 1. High-level picture

```mermaid
flowchart TB
  subgraph Accounts["Accounts Module"]
    PI[Purchase Invoice]
    PC[Purchase Challan]
    SC[Sell Challan - Jobs se]
    INV[Sales Invoice]
    VCH[Voucher / Payment]
    GST[GST Ledger]
    SL[Supplier Ledger]
    CL[Customer Ledger]
  end

  subgraph Inventory["Inventory Module"]
    II[inventory_items]
    SM[stock_movements]
    IC[inventory_categories]
    ST[Stock Tab - opening / adjustment]
  end

  subgraph Shared["Shared helpers"]
    RLM[rate_list_memory]
    RH[rate_history]
  end

  PI --> SM
  PI --> II
  PI --> SL
  PI --> GST
  PI --> RH
  PI --> RLM

  PC --> SM
  PC --> II
  PC --> SL
  PC --> GST

  SC --> SM
  SC --> II
  SC --> RH
  SC --> RLM

  ST --> SM
  ST --> II

  INV --> CL
  INV --> GST

  VCH --> SL
  VCH --> CL
```

**Golden rule:**  
`stock_movements` = **audit trail** (har IN/OUT ki line).  
`inventory_items` = **current quantity** (UI me stock dikhta hai). Dono ko save ke time update karna padta hai.

---

## 2. Shared tables (Dexie store = MySQL table)

| Dexie store | MySQL table | Role in connection |
|-------------|-------------|-------------------|
| `inventory_categories` | `crm_inventory_categories` | Item category master |
| `inventory_items` | `crm_inventory_items` | Material master + running stock |
| `stock_movements` | `crm_stock_movements` | IN/OUT ledger, document link |
| `purchases` | `crm_purchases` | Purchase invoice header |
| `purchase_items` | `crm_purchase_items` | Purchase invoice lines |
| `purchase_challans` | `crm_purchase_challans` | Purchase challan header |
| `purchase_challan_items` | `crm_purchase_challan_items` | Purchase challan lines |
| `sell_challans` | `crm_sell_challans` | Sell / labour bill (Jobs se) |
| `sell_challan_items` | `crm_sell_challan_items` | Sell challan lines |
| `supplier_ledger_entries` | `crm_supplier_ledger_entries` | Supplier ka hisaab (purchase pe credit) |
| `customer_ledger_entries` | `crm_customer_ledger_entries` | Customer ka hisaab (invoice pe debit) |
| `gst_ledger` | `crm_gst_ledger` | GST IN/OUT summary |
| `vouchers` | `crm_vouchers` | Payment entries |
| `rate_history` | `crm_rate_history` | Rate change history (purchase/sell se) |
| `rate_list_memory` | `crm_rate_list_memory` | Last-used rates (Jobs, Purchase, Inventory sab share) |

Registry: `backend/app/db/registry.py` → `RESOURCE_MODELS`  
Models: `backend/app/db/models_extra.py` (`InventoryItem`, `StockMovement`, `Purchase`, …)

---

## 3. Module entry points (UI)

### Accounts

| Screen | File | Inventory touch? |
|--------|------|------------------|
| Purchase Invoice | `src/pages/accounts/Purchase.jsx` | **Haan** — stock IN + item upsert |
| Purchase Challan | `src/pages/accounts/Challan.jsx` | **Haan** — stock IN + item upsert |
| Sell Challan (view) | `src/pages/accounts/Sellchallan.jsx` | Read-only; create Jobs se hota hai |
| Voucher | `src/pages/accounts/Voucher.jsx` | Nahi (ledger only) |
| Invoice | `src/pages/accounts/Invoice.jsx` | Partial (customer/GST; stock path alag) |
| GST Ledger | `src/pages/accounts/Gstledger.jsx` | Read aggregated GST |
| Cash Receipt | `src/pages/accounts/CashReceipt.jsx` | Nahi |

### Inventory

| Screen | File | Accounts touch? |
|--------|------|-----------------|
| Stock List | `src/pages/inventory/StockTab.jsx` | Opening stock + manual adjustment → `stock_movements` |
| Stock Movements | `src/pages/inventory/StockMovements.jsx` | Purchase / challan / sell documents se link |
| Categories | `src/pages/inventory/CategoryManager.jsx` | Master only |

### Jobs (Accounts + Inventory bridge)

| Screen | File | Role |
|--------|------|------|
| Job Sheet / Estimate | `JobSheetStep.jsx`, `EstimateStep.jsx` | `inventory_items` + `rate_list_memory` **read** (picker) |
| Challan (Labour Bill) | `src/pages/jobs/ChalanStep.jsx` | **Sell challan create** → stock **OUT** |

Shared picker: `src/components/ui/InventoryItemCombobox.jsx`

---

## 4. Data flows (detail)

### 4.1 Purchase Invoice → Stock IN (Accounts → Inventory)

**Trigger:** Accounts → Purchase → Save  
**File:** `src/pages/accounts/Purchase.jsx` (`handleSave`, ~line 828+)

**Steps (har material line ke liye):**

1. `purchases` — invoice header save  
2. `purchase_items` — line save (`material_name`, `quantity`, `rate`, …)  
3. `stock_movements` — **IN** row:
   - `movement_type`: `'in'`
   - `reference_type`: `'purchase'`
   - `reference_id`: purchase id
   - `reference_no`: invoice number
   - `material_name`, `quantity`, `unit`, `movement_date`
4. `inventory_items` — name se match (`material_name` case-insensitive):
   - mila → `stock_quantity += quantity`, rate update
   - nahi mila → naya item insert
5. `rate_history` — purchase rate log  
6. `saveRateListMemory()` — shared rate memory  
7. **Accounts side (same save):**
   - `supplier_ledger_entries` — **credit** (supplier ko dena)
   - `gst_ledger` — purchase GST entry

```mermaid
sequenceDiagram
  participant U as User
  participant P as Purchase.jsx
  participant DB as dbOperations
  participant Inv as inventory_items
  participant SM as stock_movements
  participant Sup as supplier_ledger

  U->>P: Save Purchase Invoice
  P->>DB: insert purchases + purchase_items
  loop Each material line
    P->>SM: insert IN movement (reference_type=purchase)
    P->>Inv: upsert by material_name, stock_quantity +=
  end
  P->>Sup: insert CREDIT entry
  P->>DB: insert gst_ledger
  DB-->>U: toast success
```

---

### 4.2 Purchase Challan → Stock IN

**Trigger:** Accounts → Challan (Purchase Challan) → Save  
**File:** `src/pages/accounts/Challan.jsx` (~line 553+)

Same pattern as Purchase Invoice, with differences:

| Field | Purchase Invoice | Purchase Challan |
|-------|------------------|------------------|
| Header table | `purchases` | `purchase_challans` |
| Lines table | `purchase_items` | `purchase_challan_items` |
| `reference_type` | `'purchase'` | `'purchase_challan'` |
| Supplier ledger | credit on purchase | credit + payment/challan links |

Stock IN + `inventory_items` update logic **Purchase.jsx jaisa hi** (name-based match).

---

### 4.3 Sell Challan (Jobs) → Stock OUT (Jobs → Inventory)

**Trigger:** Jobs wizard → Challan step → Save (naya challan)  
**File:** `src/pages/jobs/ChalanStep.jsx` (~line 1498+)

> Accounts → Sell Challan tab **sirf list/view** hai. Naya sell challan **Jobs → ChalanStep** se banta hai.

**Steps:**

1. `sell_challans` — header (vehicle, party, date, items JSON)  
2. Har line item ke liye:
   - `createStockMovement(..., 'out', ..., 'sell-challan', { challanId })` — `src/utils/dataFlow.js`
   - `inventory_items` — `material_name` match → `stock_quantity -= qty` (minimum 0)
3. `rate_history` + `saveRateListMemory()` — sell rates save

```mermaid
flowchart LR
  JS[Job Sheet materials] --> CS[ChalanStep Save]
  CS --> SC[sell_challans]
  CS --> SM[stock_movements OUT]
  CS --> II[inventory_items qty--]
  CS --> RLM[rate_list_memory]
```

---

### 4.4 Inventory manual — Opening & Adjustment

**File:** `src/pages/inventory/StockTab.jsx`

| Action | `reference_type` | `movement_type` | Accounts link |
|--------|------------------|-----------------|---------------|
| New item + opening qty | `'opening'` | `'in'` | None |
| Stock adjustment (add) | `'adjustment'` | `'in'` | None |
| Stock adjustment (reduce) | `'adjustment'` | `'out'` | None |

Yahan supplier/customer ledger **nahi** banta — sirf internal stock correction.

---

### 4.5 Stock Movements screen — read & drill-down

**File:** `src/pages/inventory/StockMovements.jsx`

- Saari `stock_movements` load karta hai  
- `reference_type` se source document join:
  - `purchase` → `purchases`
  - `purchase_challan` → `purchase_challans`
  - `sell-challan` / sell related → `sell_challans`
- Export CSV/PDF

Yeh screen **write nahi** karta — sirf flow ka **history view**.

---

### 4.6 Canonical integration helpers (alternate path)

Do utilities me **atomic transaction** style flow likha hai (supplier + stock + journal ek saath):

| File | Functions | Used by live pages? |
|------|-----------|---------------------|
| `src/utils/moduleIntegration.js` | `createPurchaseInvoice`, `createSalesInvoiceWithStock`, `getItemStockHistory` | **Mostly no** — reference implementation |
| `src/utils/accountModuleHelpers.js` | `postPurchaseInvoice`, `postSalesInvoice`, `createChallan` | **Mostly no** — uses `stock_transactions`, `journal_entries` |
| `src/utils/dataFlow.js` | `createStockMovement`, `recordPurchase` | **Haan** — `ChalanStep.jsx` uses `createStockMovement` |

Live UI (`Purchase.jsx`, `Challan.jsx`) apna inline logic use karta hai; `moduleIntegration.js` design doc ke hisaab se “ideal” flow hai.

---

## 5. Field mapping — purchase line → stock movement

Live pages (`Purchase.jsx` / `Challan.jsx`) ka mapping:

| Purchase / Challan field | `stock_movements` field | Notes |
|--------------------------|-------------------------|--------|
| `material.material_name` | `material_name` | Item link by **name**, not always `item_id` |
| `material.category_id` | `category_id` | |
| `material.quantity` | `quantity` | |
| `material.unit` | `unit` | |
| — | `movement_type` | always `'in'` on purchase |
| purchase id | `reference_id` | |
| invoice / challan no | `reference_no` | |
| invoice / challan date | `movement_date` | |
| — | `reference_type` | `'purchase'` or `'purchase_challan'` |

Sell challan (`dataFlow.createStockMovement`):

| Challan field | `stock_movements` | Notes |
|---------------|-------------------|--------|
| `it.productName` | `material_name` / `productName` | |
| `it.qty` | `quantity` | |
| — | `movement_type` | `'out'` |
| challan id | `reference` / `reference_id` | |
| — | `reference_type` | `'sell-challan'` |

---

## 6. Stock quantity — kaunsa column?

`inventory_items` par do fields dikhte hain codebase me:

| Column | Kaun use karta hai |
|--------|-------------------|
| `stock_quantity` | `Purchase.jsx`, `Challan.jsx`, `ChalanStep.jsx` (live saves) |
| `current_stock` | `moduleIntegration.js`, `inventoryStore.js`, `StockTab` adjustment UI |

`StockTab.jsx` display ke liye kabhi-kabhi movements se **recompute** bhi karta hai taaki UI consistent rahe.

**Risk:** Agar ek document `stock_quantity` update kare aur doosra `current_stock`, UI par stock mismatch ho sakta hai. Fix direction: ek hi column standard + har save path same helper.

---

## 7. Rate memory — cross-module glue

`src/utils/rateListMemory.js` — **Accounts, Inventory, Jobs** teeno isse rates share karte hain:

- Purchase save → last purchase rate  
- Sell challan save → last sell rate  
- Job Sheet / Estimate pickers → wahi rate suggest  

Tables: `rate_list_memory`, `rate_history`

Isse Accounts aur Inventory **direct stock ke alawa** pricing se bhi judte hain.

---

## 8. Backend & sync layer

| Layer | Path | Role |
|-------|------|------|
| Generic REST | `backend/app/api/routes/resources.py` | CRUD for all `crm_*` tables |
| Payload mapping | `backend/app/services/resource_service.py` | JSON columns (`items`, `materials`, …) MySQL me save |
| Frontend API | `src/api/resources.js` | HTTP client |
| DB bridge | `src/lib/db.js` + `src/utils/apiDbBridge.js` | Online: API first; offline queue |
| Live refresh | `src/utils/dataSync.js` → `broadcastDataChange` | Purchase save ke baad Inventory tab refresh |

**Important:** Backend **“post purchase and update stock”** jaise koi single endpoint nahi chalata. Purchase save = multiple `POST/PUT` calls (purchases, stock_movements, inventory_items, supplier_ledger, gst_ledger).

---

## 9. `reference_type` cheat sheet

| `reference_type` | Direction | Source module | Source screen |
|------------------|-----------|---------------|---------------|
| `purchase` | IN | Accounts | Purchase Invoice |
| `purchase_challan` | IN | Accounts | Purchase Challan |
| `sell-challan` | OUT | Jobs → Accounts view | ChalanStep |
| `opening` | IN | Inventory | Stock Tab (new item) |
| `adjustment` | IN / OUT | Inventory | Stock Tab (adjustment) |
| `invoice` | OUT | Accounts (helper path) | `moduleIntegration.createSalesInvoiceWithStock` |

---

## 10. End-to-end example (May purchase → stock dikhe)

1. User **Accounts → Purchase** me supplier + materials save karta hai.  
2. System:
   - Supplier ledger me **credit** (amount owed)
   - GST ledger me entry
   - Har item ke liye **stock_movements IN**
   - **inventory_items** me qty badhti hai
3. User **Inventory → Stock Movements** kholta hai → `reference_type = purchase` rows dikhti hain.  
4. User **Inventory → Stock List** me same material → updated qty.

Reverse (sell):

1. Jobs flow complete → **ChalanStep** sell challan save.  
2. **stock_movements OUT** + **inventory_items** qty kam.  
3. Accounts → Sell Challan tab me document list me dikhe.

---

## 11. Files quick reference

```
src/pages/accounts/Purchase.jsx      # Purchase IN + supplier + GST
src/pages/accounts/Challan.jsx       # Purchase challan IN
src/pages/jobs/ChalanStep.jsx        # Sell challan OUT
src/pages/inventory/StockTab.jsx     # Opening / adjustment
src/pages/inventory/StockMovements.jsx # History + export
src/utils/dataFlow.js                # createStockMovement (Jobs)
src/utils/moduleIntegration.js       # Atomic purchase/sale (reference)
src/utils/rateListMemory.js          # Shared rates
src/lib/db.js                        # dbOperations + sync
backend/app/db/models_extra.py       # InventoryItem, StockMovement, Purchase
backend/app/db/registry.py           # store → model map
backend/sql/malwa_crm_full_schema.sql # DDL
```

---

## 12. Known gaps / improvement notes

1. **Do write paths:** Live pages vs `moduleIntegration.js` — consolidation se bugs kam honge.  
2. **`stock_quantity` vs `current_stock`:** Ek standard field choose karna chahiye.  
3. **Name-based item match:** Typo / spacing se duplicate items ban sakte hain; `item_id` FK behtar.  
4. **Backend rules missing:** Server-side validation (negative stock, duplicate movement) abhi nahi — sab client pe hai.  
5. **Sell challan split:** Create Jobs me, view Accounts me — naye developers ko yeh flow yaad rakhna zaroori.

---

*Document version: 2026-09-01 — Malwa CRM web (`crm.malwatrolley.com`)*
