# 022 — Procurement engine integration audit

Date: 2026-12-17
Status: source-level audit; documentation only. No production code changed.

## 1. Repositories and responsibilities

- `SAAS` remains the multi-tenant Sales OS and the future system of record for customer RFQs, search runs, match assessments and tenant-private supplier offers.
- `magic-metal-next` is the Magic Metal corporate website and Payload CMS application. It contains useful procurement domain logic and a populated supplier catalogue snapshot, but its current data access model is not a multi-tenant SaaS contract.
- Do not connect the SAAS API directly to the Payload database. Do not copy customer or supplier price data into a public repository or expose it across tenants.
- Reuse/port deterministic domain logic only after its inputs, outputs, ownership and tests are agreed. Keep each product's database and authentication boundary separate.

## 2. Confirmed findings in magic-metal-next

### SupplierSources

File: `src/collections/SupplierSources.ts`

Fields include name, code, website, city, country, source type, enabled, publicVisible, lastCheckedAt and lastImportStatus.

### SupplierOffers

File: `src/collections/SupplierOffers.ts`

Fields include supplier relationship, globally unique externalKey, category, product, designation, size, diameter, wall, standard, price, currency, price unit, availability, sourceUrl, observedAt and raw source data.

The collection does not currently define:
- tenantId / organizationId;
- stock quantity and stock unit;
- price validity interval or VAT basis;
- delivery basis / logistics components;
- seller contact and warehouse-level location;
- field-level evidence and confirmation method;
- explicit manufacturing subtype (for example seamless vs ERW), tolerance and coating as independent typed fields.

### Access control

File: `src/access/isAuthenticated.ts`

The access function is only `Boolean(req.user)`. It confirms authentication, not tenant or organization isolation. The SupplierSources and SupplierOffers collections therefore must not be treated as safe multi-tenant stores or exposed directly to SAAS tenants.

### Product identity

File: `src/lib/procurement/productIdentity.ts`

The current identity key concatenates normalized product, designation, standard, diameter, wall, thickness and length. Normalization removes punctuation and whitespace and converts decimal commas.

This is a useful first fingerprint, but it does not yet model product family/subtype, manufacturing method, coating, tolerances, typed units or per-field confidence. A concatenated string key must not be the sole technical match rule.

### Supplier import

File: `scripts/import_supplier_catalog.ts`

The importer streams supplier data and deduplicates by externalKey. It reads:
- `private/data/e-metall-products.ndjson.gz`;
- `public/data/mc-price-snapshot.json`;
- `private/data/23met-practical-snapshot.json`.

Important correctness issue: the Metalservice importer sets availability to `price-confirmed` but does not map a price into the OfferSeed. The importer must not represent this as a confirmed price until the actual price and its unit are mapped and validated. Market-listed 23met rows also do not supply a price, which is acceptable only if UI keeps price unknown.

## 3. Integration decision

Use `magic-metal-next` as a source of domain knowledge and controlled catalogue import, not as the SaaS database.

Target boundary:

```
SAAS Request / RequestLine
        |
        v
Canonical ProductSpecification
        |
        v
Procurement Search Application Service
        |
        +---- internal tenant-scoped SupplierOffer repository
        |
        +---- explicit external source adapters (E-Metall, MC.ru, etc.)
        |
        v
MatchAssessment + OfferEvidence + SearchRun
```

The future shared contract should be versioned and independent of either ORM:
- ProductSpecification: typed dimensions/units, product family/subtype, manufacturing method, grade, standard, coating, quantity and required constraints.
- SupplierOffer: supplier/source identity, location, product specification, price/currency/unit, stock status, stock quantity/unit, observedAt, confirmedAt, validUntil and source status.
- OfferEvidence: source file/page/message, URL or file reference, field supported, capture time and confirmation type.
- MatchAssessment: exact / possible analogue / incomplete / rejected, field-level comparison, mismatch reasons, confidence and reviewer decision.
- SearchRun: enabled sources, status per source, timings, candidate counts, errors and algorithm version.

Every private offer and search result in SAAS must be scoped by tenantId/organizationId at repository and database boundaries. Public catalogues may be shared only under an explicit source and licensing policy.

## 4. Correctness gates before implementation

1. A Boolean availability signal is not a stock quantity.
2. A `price-confirmed` state requires an actual price, currency, unit and source timestamp.
3. Unknown price, quantity, VAT and delivery terms remain null/unknown, never zero.
4. Seamless and ERW pipes are distinct subtypes and cannot be collapsed into generic pipe identity.
5. Exact match requires all RFQ-required hard constraints to match.
6. An analogue must identify every deviation and require explicit approval.
7. Semantic/fuzzy similarity may retrieve candidates but cannot override a failed hard constraint.
8. Source failure, unconfigured connector and successful search with zero results are three different states.

## 5. Sequencing

The current `docs/NEXT.md` still governs execution: complete the active first-user pilot before starting additional product modules.

After the pilot and explicit unfreeze, the first implementation slice should be limited to:
1. canonical ProductSpecification and SupplierOffer contracts;
2. field-level exact-match / analogue / rejection rules;
3. offer provenance, stock quantity/unit and freshness;
4. fixtures for seamless and ERW pipe cases;
5. tenant-isolation and false-match regression tests.

Do not add vector infrastructure, paid APIs, or external LLM calls until the labelled RFQ benchmark demonstrates a measurable benefit.

## 6. Source files reviewed

- `magic-metal-next/src/collections/SupplierSources.ts`
- `magic-metal-next/src/collections/SupplierOffers.ts`
- `magic-metal-next/src/access/isAuthenticated.ts`
- `magic-metal-next/src/lib/procurement/productIdentity.ts`
- `magic-metal-next/scripts/import_supplier_catalog.ts`
- `SAAS/docs/NEXT.md`
- `SAAS/docs/021-rfq-product-search-research-and-blueprint.md`
