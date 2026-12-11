# Firestore schema v2 (web app)

v2 lives **next to** v1 under the same `households/{hid}` document, in new collection
names, so the Flutter app's data is never touched. At cutover v1 becomes read-only;
after the family is happy with the web app, v1 collections are deleted (backup:
`gs://simplebudget-family-backup/2026-12-11`).

## Conventions

- **Money** is an integer number of agorot (`amount: 31240` = 312,40 ₪). No floats.
- **Dates** are Firestore `Timestamp`s. Every transaction also carries `monthId`
  (`yyyy-MM`) so a month is one equality query.
- **Names** are a single `name` string (the household types them in its own language).
- **IDs from v1 are kept** for groups, envelopes, bills and loans, and prefixed for
  transactions (`e_`, `d_`, `i_`, `p_`, `w_`, `a_`), so the migration is idempotent:
  running it twice writes the same documents.
- Aggregates (`summary`, `balance`, `remaining`) are written **only by Cloud Functions**,
  recomputed from transactions (never incremented), so retries can't double count.

## Collections under `households/{hid}`

| Collection | v1 source | Fields |
|---|---|---|
| (household doc) | same | `name, memberIds[], memberProfiles{uid:{name,color}}, inviteCode, currency, createdBy, schemaVersion: 2` |
| `groups/{id}` | `categories` | `name, color "#rrggbb", icon, kind: monthly\|spend\|savings, order, archived, target?` |
| `envelopes/{id}` | `subcategories` | `groupId, name, order, archived, target?, targetDate?, includeInTotal, openingBalance, balance*` |
| `periods/{yyyy-MM}` | `months` + `plans` | `status, notes?, leftoverFromPrior, plan{envelopeId:{amount, name?}}, summary*{income, spent, saved, debtPaid, planned, remaining, byEnvelope{id:{spent, saved}}, byMember{uid: spent}}` |
| `transactions/{id}` | `expenses, deposits, incomeEntries, loanPayments`, pot withdrawals | see below |
| `incomeSources/{id}` | `months/*/incomeSources` (deduplicated) | `name, order, archived` |
| `bills/{id}` | `recurringBills` | `name, amount, dayOfMonth, envelopeId?, active` |
| `debts/{id}` | `loans` | `name, kind: installment\|balance, original, monthlyPayment?, totalInstallments?, dueDay?, interestRate?, note?, status, order, openingRemaining, openingPaidInstallments, remaining*, paidInstallments*` |

`*` = maintained by Cloud Functions.

### `transactions/{id}`

```
type:        expense | income | deposit | withdrawal | adjustment | loanPayment
amount:      int agorot, > 0 (adjustment may be negative)
date:        Timestamp
monthId:     "yyyy-MM"
envelopeId?: expense / deposit / withdrawal / adjustment
sourceId?:   income
debtId?:     loanPayment
reducesBalance?: loanPayment (default true)
memberId:    whose spend it is ("чья трата"); "shared" for common
note?:       free text
tags:        ["шабат", "школа"]  (lower-case, no "#")
createdBy, createdAt, updatedAt
migratedFrom?: v1 document path (only on migrated docs)
```

Month totals use the same rules as the Flutter app:
`remaining = income − expenses − deposits − loanPayments`. Withdrawals and
adjustments move pot balances only (a v1 withdrawal that was credited as income is
already an income transaction).

Pot balance: `openingBalance + deposits − withdrawals + adjustments`.

### Queries the app needs (indexes in `firestore.indexes.json`)

- month: `transactions where monthId == m` (single-field, automatic)
- search by tag: `where tags array-contains t order by date desc`
- member filter: `where memberId == u order by date desc`
- pot history: `where envelopeId == e order by date desc`
- debt history: `where debtId == d order by date desc`

## Migration mapping

| v1 | v2 |
|---|---|
| `categories/{id}` | `groups/{id}`: name = nameRu or nameEn, color from ARGB int |
| `subcategories/{id}` | `envelopes/{id}`; `openingBalance` = first month's `potBalances.openingBalance` |
| `months/{m}` + `plans/{sub}` | `periods/{m}` with `plan` map (month-only name overrides kept) |
| `expenses/{x}` | `transactions/e_{x}` expense |
| `deposits/{x}` | `transactions/d_{x}` deposit |
| `incomeEntries/{x}` | `transactions/i_{x}` income; per-month `incomeSources` merged by name |
| `loanPayments/{x}` | `transactions/p_{x}` loanPayment |
| `potBalances.withdrawn` per month | `transactions/w_{m}_{sub}` withdrawal (v1 kept only the monthly total) |
| opening balance that differs from the prior month's closing balance | `transactions/a_{m}_{sub}` adjustment |
| `loans/{id}` | `debts/{id}`; opening values chosen so that `remaining` and `paidInstallments` equal v1 after replaying payments |
| `createdBy` | `memberId` and `createdBy` |
| `#words` in notes | `tags` |

The script prints a reconciliation per month (income, spent, saved, debt paid),
per pot (balance) and per debt (remaining) — v1 vs v2 — and refuses to apply if any
line differs by more than 1 agora.
