# RFQ Product Search: technical research and implementation blueprint

Date: 2026-12-16
Status: research-backed design; no production code changed in this document update.

## 1. Product requirement

The primary differentiator of Magic Metal Sales OS is reliable discovery of the exact products requested by a customer across multiple supplier/catalog databases and internal price files.

The search must maximize recall without sacrificing technical precision:
- find relevant offers even when wording, abbreviations, units, or source schemas differ;
- never silently substitute a technically different product;
- distinguish exact match, acceptable analogue, incomplete candidate, and rejected candidate;
- preserve evidence for supplier, location, stock quantity, price, currency, source, and observation/confirmation time;
- never infer stock quantity from a Boolean in-stock flag or treat missing price/logistics as zero.

## 2. Current code audit: what exists and what does not

### SAAS repository

Verified in current `main`:
- Request intake and line-item domain model exist.
- `POST /requests/parse` and `POST /requests/parse/file` support text, CSV, XLSX and text-layer PDF parsing; built-in parser is rule-based and E-Metall parse is attempted first.
- `POST /requests/:id/search` maps request lines to E-Metall DTOs and invokes `EMetallIntegrationService.search()`.
- Search results are stored as a JSON field on Request.
- E-Metall adapter has filter/parse/search endpoints and configuration/status handling.
- Latest API workflow run on 2026-12-16 completed successfully. This confirms that workflow run, not production search quality or external connector availability.

Important limitations found in code:
- E-Metall HTTP client posts to configured external `/search` endpoint; when not configured it returns `NOT_CONFIGURED` and an empty offer list.
- The E-Metall webhook currently acknowledges receipt only; it does not dispatch or persist asynchronous results.
- Search DTO offer fields are currently thin: supplier, region, optional price/currency/lead time/inStock/isAnalogue/matchedLineIndex. No explicit stock quantity/unit, evidence URL, source timestamp, price validity, seller contact, VAT basis, delivery basis, or confirmation status.
- Search orchestration currently delegates one search call to E-Metall. No in-repository multi-source candidate retrieval, fusion, reranking, hard technical validation, or search-quality evaluation dataset was verified.
- Parsed request lines retain key fields but are not yet a full canonical product specification with normalized units, tolerances, confidence and missing-field requirements.
- `searchResult` is stored as opaque JSON rather than normalized offer/evidence records suitable for audit, deduplication and historical comparison.

### magic-metal-next repository

The repository contains a procurement engine with normalization, landed-cost calculation, ranking, splitting/quantity splitting, reliability and risk logic, plus Payload collections for requests, supplier offers and supplier sources. This is valuable business logic to reuse or port behind a clearly defined contract; it is not evidence that a production-wide supplier search index or live supplier connectors are already operating.

Do not rewrite or discard either repository. Resolve the integration boundary before source-code changes.

## 3. Open-source methods worth adopting

### A. Hybrid retrieval: lexical + semantic + structured search

**pgvector**: https://github.com/pgvector/pgvector
- PostgreSQL vector similarity with HNSW/IVFFlat indexes.
- Explicitly documents combining vector search with PostgreSQL full-text search.
- Provides examples using Reciprocal Rank Fusion (RRF) and cross-encoder reranking.
- Strong first option because SAAS already uses PostgreSQL; avoid adding a separate vector database before measuring need.

**Qdrant**: https://github.com/qdrant/qdrant
- Hybrid dense + sparse retrieval, multi-stage prefetch, RRF/DBSF fusion and reranking.
- Useful reference architecture and possible future search service if scale or isolation needs justify a separate vector engine.
- Do not introduce it by default: first benchmark PostgreSQL full-text + pgvector against real RFQs.

**Qdrant hybrid search demo**: https://github.com/qdrant/qdrant_demo
- Demonstrates semantic, keyword and hybrid retrieval over the same catalog.
- Useful small reference for retrieval comparisons.

### B. Multilingual embeddings and reranking

**FlagEmbedding / BGE**: https://github.com/FlagOpen/FlagEmbedding
- BGE-M3 supports multilingual dense, sparse and multi-vector retrieval.
- BGE reranker models score query-document pairs and are intended to rerank a smaller candidate set.
- Evaluate multilingual BGE-M3 and BGE reranker v2-m3 on Russian metal nomenclature before selecting a model.
- Embeddings are candidate discovery signals only; they must never override hard engineering constraints.

### C. Entity resolution and deduplication

**Splink**: https://github.com/moj-analytical-services/splink
- Probabilistic record linkage across imperfect records and SQL-backed data.
- Useful for identifying duplicate supplier offers/catalog records where names, addresses, identifiers and product descriptions differ.
- Use as a method/reference first; do not add a separate Python runtime until the volume and quality problem warrants it.

### D. Relevance evaluation

Build an internal labelled RFQ benchmark before choosing a model or tuning weights. Measure:
- Recall@K: whether the correct offer appears among candidates;
- Precision@K and nDCG@K: whether the best technical matches rank highest;
- exact-match accuracy and false-analogue rate;
- coverage of price, stock quantity, supplier and freshness evidence;
- latency and cost per RFQ.

Use held-out RFQs. Never tune and report quality on the same examples only.

## 4. Recommended search pipeline

### Stage 0 — canonicalize the requested line

Create a canonical product specification with:
- product family and subtype (e.g. pipe → seamless / ERW);
- steel grade and normalized aliases;
- GOST/TU/OST and revision/year where available;
- dimensions as typed numeric fields with units (OD, wall thickness, length, width, etc.);
- coating/surface/treatment;
- quantity + unit;
- required tolerances and technical notes;
- source raw text, parser confidence and manual corrections.

Do not collapse different product families or pipe manufacturing methods into one generic “pipe”.

Normalize decimal separators, Cyrillic/Latin lookalikes, multiplication signs, whitespace, grade aliases and units. Preserve the original value alongside every normalized value. Do not silently assume missing steel grade, GOST or dimension.

### Stage 1 — retrieve broadly from all enabled sources in parallel

Each source adapter must return the same normalized candidate contract and source provenance:
1. exact identifiers / GOST / grade / dimensional database queries;
2. PostgreSQL full-text/BM25 lexical search over descriptions and aliases;
3. fuzzy matching for spelling, separators, abbreviations and minor formatting differences;
4. semantic vector retrieval for synonyms and differently worded descriptions;
5. internal supplier price files and historical offers;
6. external catalog adapters (E-Metall, MC.ru, supplier sites and other explicitly enabled sources).

Use source-specific filters early (region, product family, source permissions), but do not over-filter before retrieval and lose valid candidates.

### Stage 2 — merge and deduplicate candidates

- Merge candidate lists with RRF initially; compare DBSF and calibrated weighted fusion on the labelled benchmark.
- Deduplicate by supplier + source item identifier where available, then by normalized product fingerprint and offer validity window.
- Keep distinct supplier offers for the same product; deduplication must not erase competing sellers or different stock locations.
- Preserve links to all source records and the best evidence for each field.

### Stage 3 — hard technical validation

Apply engineering constraints before commercial ranking:
- product family and subtype;
- grade;
- standard/specification;
- key dimensions and thickness;
- manufacturing method;
- coating and treatment;
- tolerances and permitted substitution rules.

Return explicit mismatch reasons. Exact match and analogue must be separate result classes. A semantic score cannot convert a failed hard constraint into an exact match.

Analogue rules must be explicit, product-family-specific and configurable; if substitution is not authorized by the RFQ or a manager, mark it as a possible analogue requiring approval.

### Stage 4 — rerank valid candidates

Only rerank the retrieved shortlist, not the entire catalogue. Candidate signals:
- exact field matches and severity of deviations;
- lexical/BM25 rank;
- semantic similarity;
- reranker score;
- source reliability and evidence quality;
- freshness of price/stock confirmation;
- quantity fit, MOQ, available quantity and delivery region;
- lead time, delivery and landed cost when known.

Do not combine raw BM25 and cosine scores directly without normalization or rank fusion.

### Stage 5 — verify commercial facts and show evidence

Every offer should expose:
- supplier legal/display name and contact/source URL;
- city/warehouse;
- product description and normalized characteristics;
- exact / analogue / incomplete classification and reasons;
- price, currency, VAT basis, unit and price timestamp;
- stock quantity + unit, or explicitly “quantity not provided”;
- stock status separately from quantity;
- confirmation method: direct supplier confirmation / source listing / historical file / unverified;
- observedAt, confirmedAt, validUntil if known;
- delivery/lead time and missing cost components.

Do not invent values. “In stock” without quantity is not a tonnage value. An old price must be visibly stale, not presented as current.

## 5. Canonical data contract to implement

Separate entities:
- ProductSpecification — normalized technical identity requested by client.
- SupplierProduct — source-specific catalogue record.
- SupplierOffer — commercial offer from a supplier/location at a point in time.
- OfferEvidence — URL/file/message, field supported, observedAt, confirmation type.
- SearchRun — query version, source adapters, timings, candidate counts, errors and model versions.
- MatchAssessment — exact/analogue/rejected, field-level comparison, reasons, confidence and reviewer decision.

Avoid storing the entire search state only in Request.searchResult JSON. Keep request history and a link to a SearchRun; persist offers/evidence as queryable records.

Tenant and organization scoping must be enforced at every query. Public catalogue records may be shared only under an explicit source/licensing policy; customer-specific price files and supplier terms remain tenant-isolated.

## 6. Proposed implementation order

P0 — before model work:
1. Define canonical specification and normalized offer contracts.
2. Add test fixtures for steel products and pipes (seamless and ERW separately).
3. Add field-level exact/analogue/rejection rules and explainable mismatch reasons.
4. Add offer provenance and stock quantity/unit/freshness fields.
5. Keep existing E-Metall adapter but make source status/errors and empty results explicit in UI.

P1 — retrieval:
1. Implement exact structured search and PostgreSQL full-text/BM25.
2. Add fuzzy aliases and normalized product fingerprints.
3. Add candidate union + RRF.
4. Benchmark pgvector dense retrieval on the same RFQ set; enable only if it improves Recall@K.
5. Add BGE multilingual reranker for top candidates only if it improves nDCG/precision enough to justify inference cost.

P2 — multiple sources:
1. Implement adapters for internal price files and supplier catalogues.
2. Add E-Metall, MC.ru and direct supplier-source adapters as separately monitored connectors.
3. Add source-specific freshness and direct confirmation workflows.
4. Add candidate deduplication and historical offer tracking.

P3 — feedback and optimization:
1. Capture manager decisions: exact, analogue accepted/rejected, wrong match, missing source.
2. Build hard-negative examples from false matches.
3. Use feedback to tune aliases, field weights and reranker; do not train on unreviewed labels.
4. Monitor Recall@K, false-analogue rate, freshness, latency and quote conversion.

## 7. Acceptance tests / initial benchmark

Use 100 real Magic Metal RFQs, with at least:
- 30 pipe requests (seamless and ERW separated);
- 20 sheet/plate requests;
- 10 beams/channels/angles;
- 10 round/bar/rebar requests;
- remaining RFQs from other active product families.

For each line, label:
- exact supplier products;
- acceptable analogues (and why);
- unacceptable near-matches;
- required fields and allowable tolerances;
- known stock/price evidence and its date.

Acceptance gates for the first pilot (targets to validate, not claimed results):
- exact requested product appears in top 10 for at least 95% of benchmark lines where a source record exists;
- no critical hard-constraint mismatch is labelled exact;
- every analogue displays the exact deviation and needs approval;
- 100% of displayed prices and stock facts carry source and timestamp;
- unknown stock quantity remains unknown;
- no source failure is silently represented as “no matching products”.

## 8. Architecture decision

Start with PostgreSQL structured filters + full-text/BM25 + pgvector as an optional retrieval layer, because it fits the existing SAAS PostgreSQL stack and minimizes infrastructure. Use RRF to merge candidate lists. Add a multilingual cross-encoder reranker only after candidate recall is adequate and benchmarked. Treat Qdrant as a measured future option, not a mandatory dependency.

Reuse the procurement engine in magic-metal-next for landed cost, supplier ranking, split allocation, reliability and risk after a clean contract is agreed. Keep SAAS as the primary Sales OS workflow and avoid duplicating search logic across repositories.

## 9. Research sources

- pgvector: https://github.com/pgvector/pgvector — PostgreSQL vector search and hybrid full-text/vector retrieval; RRF/cross-encoder examples.
- Qdrant: https://github.com/qdrant/qdrant — hybrid sparse/dense and multi-stage retrieval.
- Qdrant demo: https://github.com/qdrant/qdrant_demo — semantic vs keyword vs hybrid comparison.
- Qdrant hybrid search documentation: https://qdrant.tech/documentation/search/hybrid-queries/
- Qdrant reranking tutorial: https://qdrant.tech/documentation/tutorials-basics/reranking-hybrid-search/
- FlagEmbedding: https://github.com/FlagOpen/FlagEmbedding — multilingual BGE-M3 and reranker models.
- Splink: https://github.com/moj-analytical-services/splink — probabilistic entity resolution and deduplication.

## 10. Guardrails

- Do not silently substitute technical specifications.
- Do not invent prices, stock quantity, supplier identity or delivery terms.
- Do not rank unknown logistics as zero cost.
- Do not expose internal purchase costs or margin in client-facing quotes.
- Do not send customer or supplier messages without manager approval.
- Do not add a new vector database or paid API until measured benefit and operating cost are clear.
