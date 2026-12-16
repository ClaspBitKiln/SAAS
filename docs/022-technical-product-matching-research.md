# Technical product matching research and recommended algorithm

Date: 2026-12-16

## Executive decision

For metal products, do not use a single fuzzy score or an LLM as the final matching authority. Use a cascade:

1. Parse the RFQ into a typed specification, preserving the original text and provenance for every field.
2. Normalize only representation differences (Unicode, decimal separators, dimensions, units, aliases) without changing engineering meaning.
3. Generate a high-recall candidate set with multiple retrieval paths: structured filters, exact identifiers, PostgreSQL full-text/BM25, fuzzy aliases, and optionally multilingual dense/sparse retrieval.
4. Merge candidate lists with Reciprocal Rank Fusion (RRF) as the safe initial default.
5. Apply deterministic hard-constraint validation. A known mismatch in product family/manufacturing method, grade, standard, geometry, coating or tolerance must never be overridden by semantic similarity.
6. Rerank only technically admissible candidates with a cross-encoder or learned pairwise model, then add commercial ranking (price, available quantity, location, freshness, delivery).
7. Return an explainable status and field-level evidence, not a bare similarity percentage.

This is the best practical architecture for the SAAS product because it combines recall, precision, explainability, low operating cost and safety against technically invalid substitutions. The exact best model and thresholds must be selected on a labelled Magic Metal benchmark; no public benchmark proves one universal algorithm for Russian metal assortment.

## What established projects do

### Qdrant: hybrid retrieval and fusion

Qdrant documents dense semantic retrieval, sparse/lexical retrieval and BM25 full-text retrieval, multi-stage prefetch, RRF and DBSF fusion. Its guidance says semantic retrieval may miss exact identifiers while lexical retrieval may miss paraphrases. It recommends RRF when there is no evaluation set or reliable score calibration; weighted RRF/DBSF should be compared on labelled queries. It also explains that fusion can only reorder candidates already retrieved.

Sources:
- https://qdrant.tech/documentation/hybrid-queries/
- https://qdrant.tech/documentation/search-tuning/hybrid-search/

### Sentence Transformers: retrieve then rerank

The Sentence Transformers reference architecture uses a fast lexical or bi-encoder retriever to collect a shortlist (for example, around 100 candidates), then scores query-candidate pairs with a cross-encoder. Cross-encoders are more accurate for pairwise relevance but slower because each pair must be processed, so they belong after retrieval, not across the whole catalogue.

Sources:
- https://www.sbert.net/examples/sentence_transformer/applications/retrieve_rerank/README.html
- https://www.sbert.net/docs/package_reference/cross_encoder/model.html

### BGE-M3 / FlagEmbedding

BGE-M3 supports multilingual dense, sparse and multi-vector retrieval. Its project recommends hybrid retrieval followed by reranking and lists multilingual BGE reranker models. This is a credible candidate for Russian-language discovery and reranking experiments, not proof of engineering equivalence.

Sources:
- https://github.com/FlagOpen/FlagEmbedding
- https://github.com/FlagOpen/FlagEmbedding/tree/master/research/BGE_M3

### Splink and Zingg: entity resolution, not engineering substitution

Splink compares fields independently using configurable comparison levels, blocking rules and probabilistic linkage. Its docs stress that blocking determines which candidate pairs are even considered; multiple blocking rules help avoid losing true matches. Zingg learns field-level similarity from labelled pairs and uses blocking to avoid quadratic all-pairs comparison. These tools are useful for supplier/catalog deduplication and linking differently written records. They should not be used as the sole engineering compatibility engine.

Sources:
- https://moj-analytical-services.github.io/splink/topic_guides/comparisons/comparisons_and_comparison_levels.html
- https://moj-analytical-services.github.io/splink/demos/tutorials/03_Blocking.html
- https://github.com/zinggAI/zingg

### RapidFuzz

RapidFuzz provides fast edit-distance and token similarity functions plus batch extraction. Use it for spelling variants, supplier naming, abbreviations and noisy descriptions. Do not treat a high string score as proof that two steel grades or product standards are equivalent.

Source:
- https://rapidfuzz.github.io/RapidFuzz/Usage/process.html

## Recommended matching model for metal products

### A. Canonical specification

Each RFQ line and supplier offer should map to typed attributes with raw value, normalized value, source and extraction confidence:

- product family and subtype;
- manufacturing method (for pipes: seamless, ERW, spiral-welded, etc.);
- profile/section designation;
- dimensions as numeric values with units and semantic roles (OD, wall, width, thickness, length, side A/B, etc.);
- steel grade / material designation;
- GOST, TU, OST, EN, ASTM or other standard, including revision where available;
- coating, surface finish and treatment;
- tolerances and technical class;
- quantity and unit;
- delivery/location constraints;
- source text and source location (file, sheet, row, page, cell).

Never collapse different semantic dimensions into an untyped dimension string if the parser can identify them. Preserve raw text permanently.

### B. Normalize without changing meaning

Safe normalization:
- Unicode NFKC, whitespace and punctuation;
- Cyrillic/Latin lookalikes only in controlled identifier fields, with original retained;
- decimal comma/dot;
- multiplication symbols and dimension separators;
- explicit unit conversion to canonical units;
- known aliases for product names and standards, with provenance.

Unsafe normalization:
- silently converting one steel grade into another;
- assuming a missing GOST or grade;
- treating seamless and ERW as the same;
- interpreting nominal pipe size as outside diameter without a source rule;
- treating approximate dimension tolerance as exact equality.

### C. Candidate generation (recall first)

Run these retrieval legs in parallel:

1. Exact structured filters over product family, manufacturing method, standard, grade and dimensions.
2. Exact identifier lookup: SKU, supplier code, GOST/TU and profile designation.
3. PostgreSQL full-text/BM25 over raw and normalized descriptions.
4. Alias/fuzzy retrieval (RapidFuzz or SQL trigram) for typos, abbreviations and inconsistent formatting.
5. Optional dense/sparse multilingual retrieval (BGE-M3) for synonyms and free-form descriptions.
6. Internal historical offers and supplier price-list rows, each retaining date and source.

Use broad but controlled blocking to reduce candidate count. Multiple independent blocking keys are safer than one overly strict block. Merge rankings with RRF initially. Measure RRF against DBSF and tuned weighted RRF after labelled data exists.

### D. Technical gate (precision and safety)

Apply field-specific rules before any commercial ranking:

- Hard constraints: known mismatch in product family, manufacturing method, grade (unless explicit approved substitution), standard (unless rule allows it), dimensions outside specified tolerance, profile, coating or required class => REJECTED for exact match.
- Missing critical attribute on the offer => INCOMPLETE, not EXACT.
- All requested critical attributes present and matching => EXACT.
- Allowed grade substitution => ANALOGUE_STEEL, with the exact versioned rule and technical source.
- Different length/width/cut size => ANALOGUE_CUTTING only if the requested use and cutting constraints allow it; calculate waste, cutting and feasibility.
- Other changes => ANALOGUE_OTHER or REJECTED; explain every deviation.
- Quantity sufficiency is a separate commercial check, not a technical match attribute. A technically exact offer may have insufficient stock.
- Do not let an LLM, embedding score or reranker override a hard mismatch.

Use tolerances as explicit intervals and units, not string similarity. A tolerance must come from the RFQ, standard or approved rule; never invent it.

### E. Rerank and commercial score

Only rerank candidates that pass the technical gate or are explicitly classified as analogues. Pair the structured RFQ summary with the supplier offer summary and use a cross-encoder (test BGE-reranker-v2-m3) to rank descriptive relevance. Then apply transparent business features:
- technical completeness;
- exact vs approved analogue class;
- quantity coverage;
- price normalized to comparable unit and VAT basis;
- warehouse/city and delivery feasibility;
- source reliability and confirmation type;
- observedAt/confirmedAt/validUntil freshness;
- lead time and known logistics cost.

Keep technical status separate from commercial rank. Cheapest is not necessarily the best match.

## Product-specific rules and examples

- Request: seamless pipe 57x3.5, Ст20, ГОСТ 8732-78. Offer: ERW pipe 57x3.5, Ст20. Result: REJECTED as exact due to manufacturing method mismatch.
- Same seamless pipe but supplier omitted grade and standard: INCOMPLETE, even if dimensions match.
- Same geometry and standard, different steel grade: REJECTED as exact; only a versioned, approved substitution rule may create an analogue.
- Same grade and manufacturing method, different length: cutting/length analogue only if length tolerance, cut feasibility, minimum lengths and waste are evaluated.
- Same sheet size and grade, stock less than requested: exact technical match, insufficient quantity commercially. Do not change technical status to analogue.
- Supplier says “in stock” without quantity: stock status may be reported, but stock tonnage remains unknown.

## Explainability and persisted evidence

Every MatchAssessment should retain:
- requestLineId and supplierOfferId;
- status and reason codes;
- requested vs offered values for each compared field;
- missing fields;
- applied substitution/cutting rule ID and version;
- retrieval paths and ranks (BM25, fuzzy, vector);
- reranker version and score (if used);
- source URL/file/sheet/row;
- observedAt, confirmedAt, validUntil;
- human override, user, timestamp and reason.

Do not store only one opaque final score. Do not merge distinct suppliers, warehouses, lots or offer validity periods.

## Evaluation plan

Build a labelled benchmark from 100+ real, sanitized RFQ lines and catalogue rows. Start with 20–30 difficult examples, especially pipes, structural sections, sheets, stainless grades, fasteners and wire rope. Include hard negatives that look almost identical but differ in one critical field.

Measure separately:
- Candidate Recall@50 / Recall@100: was the valid item retrieved at all?
- Precision@10 and nDCG@10: were the best candidates ranked first?
- Exact-match precision: how many EXACT labels are genuinely exact?
- False-exact rate: critical metric; target zero on the controlled benchmark.
- Analogue correctness and approval rate.
- Attribute extraction accuracy per field.
- Stock/price evidence coverage and freshness.
- Latency and cost per RFQ line.

Split train/validation/test by source or time, not random duplicate rows, to avoid leakage. Tune thresholds only on training/validation data and report final metrics on held-out data. Review false positives separately from missed candidates.

## Implementation order in SAAS

1. Keep PostgreSQL and the current NestJS architecture. Do not add a separate vector database at this stage.
2. Replace untyped dimensions with typed attributes incrementally; preserve compatibility with existing RequestLine data.
3. Expand SupplierOffer evidence fields and persist MatchAssessment separately from raw search output.
4. Implement exact structured retrieval and field-level deterministic validator first.
5. Add PostgreSQL full-text and fuzzy retrieval; measure Recall@K.
6. Add pgvector/BGE-M3 only if it measurably improves recall on Russian RFQs.
7. Add BGE multilingual cross-encoder reranking only after a stable candidate set exists.
8. Add Zingg/Splink-style probabilistic linkage only for catalogue/supplier deduplication if duplicates justify the complexity.
9. Add approved grade/cutting substitution matrices with source references, effective dates and organization-level ownership.
10. Run benchmark and compare variants before enabling new ranking in production.

## Final recommendation

The highest-value first implementation is not an LLM “guessing the closest item”. It is a typed engineering specification plus a hard-rule validator, with hybrid retrieval feeding it. Use PostgreSQL FTS + structured filters + RapidFuzz first; then benchmark BGE-M3 hybrid retrieval and BGE reranking. Use Splink/Zingg for deduplication, not for deciding that two different steel products are interchangeable. Keep all analogues explicit and require approval for substitutions.
