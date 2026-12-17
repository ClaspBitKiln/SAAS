# Competitor benchmark: technical product matching in metal and industrial procurement

Research date: 2026-12-16
Scope: public descriptions and technical case studies. This is not a reverse-engineering of closed source code. Separate disclosed implementation from marketing claims and inference.

## Executive summary

The most technically informative public examples are:

1. Platferrum / Severstal / SimbirSoft: supervised Russian BERT classification trained on linked supplier-product cards, then cosine-nearest-neighbour matching in embedding space. This is the strongest metal-specific public ML precedent.
2. Panfilov Consulting: hybrid PostgreSQL search that runs structured exact-attribute SQL, full-text search and vector search in parallel, then combines/reranks with business rules. This is the closest disclosed architecture to the recommended SAAS retrieval stack.
3. Nyoka metallurgy-pricing case: ML pattern matching across chemical composition, fraction and quality parameters. Relevant to batch/chemical product equivalence, but not a general metal-trading RFQ engine.
4. Sortium: product-level AI extraction and catalogue autoverification by GOST, but public materials do not disclose the internal matching model or score formula.
5. ИИсчёт: AI normalization and hybrid search over uploaded price lists; unit checking and analogue selection; public algorithm details and independent validation are unavailable.
6. MetallB2B: strong commercial offer comparison and supplier split allocation, but public materials do not describe an automated technical matching algorithm.
7. Ferritich: AI extracts RFQ items and searches suppliers through Metallopoisk; public materials do not show field-level technical validation.
8. МБС.НСИ: catalogue normalization, fuzzy matching, vector search and canonical product cards; adjacent procurement NSI use case.

## 1. Platferrum: supervised BERT classification and cosine similarity

Primary sources:
- https://www.simbirsoft.com/portfolio/sozdanie-modeli-raspoznavaniya-na-osnove-iskusstvennogo-intellekta-dlya-kompanii-platferrum/
- https://habr.com/ru/companies/severstal/articles/792028/
- https://www.uplinesoft.com/project/creation-of-ai-recognition-models-for-the-b2b-marketplace-platferrum

Disclosed facts:
- Marketplace had about 70+ suppliers and 20,000 offers at the point described in the ML case.
- Approximately 30,000 reference product cards and 120,000 supplier product cards were used.
- Each card had text description and product attributes; example attributes: category/manufacturing description, dimensions, steel grade, GOST.
- Existing links between supplier cards and reference cards supplied training labels.
- RFQ/product extraction was treated as NER: product description, quantity and unit.
- Models included Russian BERT-like models rubert-tiny2 and sbert_large_nlu_ru; YandexGPT and Llama were also evaluated for extraction, with prompt universality and compute/integration concerns.
- Approximately 4,000 supplier RFQ texts were labelled for extraction.
- For product-card matching, each reference product was treated as a class. A pretrained rubert-tiny2 was given a linear classification layer with one output per reference class and softmax.
- BERT output embeddings were aggregated (mean pooling plus max pooling cited as an example).
- After training, the classification layer was removed and nearest products were selected by cosine similarity between BERT embeddings.
- Rare classes were filtered and data augmentation applied to reduce overfitting.
- Earlier Habr article describes the initial approach: supplier feeds were normalized by per-supplier configs; initially exact string matching linked supplier cards to reference cards; accumulated links then enabled ML automation. It also describes Elasticsearch as the catalogue search engine.

What to learn:
- Build and retain a labelled corpus of real supplier-card ↔ canonical-product links.
- A canonical reference catalogue is a major asset; matching is not only a query-time trick.
- Use ML to remove manual supplier-specific normalization configurations.
- Treat extraction and catalogue identity matching as two separate models/tasks.
- Use nearest-neighbour embeddings to generate/recommend likely canonical identities.

Limitations / caution:
- The disclosed model is primarily catalogue identity matching, not a fully described engineering equivalence validator.
- Public article does not document a post-match hard gate for dimensions, steel grade, standard or manufacturing method. Do not assume one exists.
- A single-character difference in a critical technical field can be semantically close but technically decisive. Cosine similarity must never be the final authority for exact match or substitution.

## 2. Panfilov Consulting: structured SQL + full-text + vector hybrid search

Primary source:
- https://panfilov.consulting/cases/metallurgy-bot

Disclosed facts:
- Case for a stainless steel distributor; PostgreSQL, n8n and GPT-4o.
- LLM reads documents and extracts positions.
- Query is parsed into explicit attributes such as product type, diameter, wall thickness and steel grade.
- One SQL operation runs three search legs in parallel:
  1. fast path on exact attributes;
  2. full-text search;
  3. vector search by semantic similarity.
- Results are combined and business rules rerank them: candidates with wrong product type are penalized; exact attribute matches are boosted.
- Manager can manually confirm/correct result (human-in-the-loop).
- Vendor reports a 20+ line complex order reduced from 30–40 minutes to 45 seconds. This is a vendor-reported case result, not independently benchmarked.

What to learn:
- Parallel retrieval beats choosing between exact SQL and vectors.
- Exact attributes must influence ranking more strongly than semantic closeness.
- Candidate search and final validation are separate stages.
- Human correction can produce labelled training data.

Limitations / caution:
- Public case does not disclose score weights, thresholds, training dataset, held-out accuracy or field-specific hard-rejection rules.
- “Penalize wrong type” is weaker than a hard reject when product type is a critical constraint. SAAS should reject known incompatibility for EXACT status.

## 3. Sortium: AI extraction + catalogue autoverification by GOST

Primary sources:
- https://sortium.ru/
- https://sortium.ru/terms

Disclosed facts:
- AI extracts product lines and characteristics from text/files.
- Public demo shows parsed products, characteristics, quantity, catalogue verification, supplier offers, conversion, VAT and margin.
- Product types include pipe, sheet, rebar, beam, channel, angle, bar and others.
- Public copy describes automatic catalogue reconciliation by GOST and technical characteristics and analogue selection.
- Terms define autoverification as automated matching of recognized product lines to the service catalogue by technical characteristics.
- Terms explicitly say extraction may contain errors; user must verify; catalogue may be incomplete; supplier prices are reference information and availability/prices must be confirmed with supplier.

Not disclosed:
- Embedding model, classifier, tokenization, attribute weights, thresholds, candidate retrieval, technical hard gates, benchmark design or independently audited exact-match precision.

What to learn:
- Product workflow and UX: recognition → catalogue reconciliation → supplier offers → unit conversion → CP.
- Make missing catalogue items explicit and retain verification/edit stage.
- Keep stock/price confirmation separate from catalogue identity matching.

## 4. ИИсчёт: private price-list matching with hybrid search

Primary source:
- https://iishet.ru/

Disclosed facts:
- Supplier uploads Excel nomenclature/price list; service builds a searchable base.
- AI maps differently worded RFQ descriptions to price-list items.
- Public page explicitly mentions AI normalization and hybrid search.
- Unit normalization is important: pcs variants normalize together; incompatible units such as kg and litres are flagged.
- Service checks matching, suggests analogues, and lets user verify before sending an invoice.
- It advertises 99.4% on 2,500 queries, but this is a vendor claim; no public test set, metric definition, class balance, or independent audit is provided.

Not disclosed:
- Exact hybrid-search components, embedding model, fuzzy algorithm, thresholds, field-level technical rules, training corpus or evaluation protocol.

What to learn:
- Private tenant catalogue is the source of truth.
- Unit compatibility is a separate validation layer.
- “Not found” should be explicit rather than forcing a wrong match.
- Keep analogue suggestion separate from exact item selection.

## 5. MetallB2B: technical identity assumed at line level, commercial allocation is the differentiator

Primary sources:
- https://metallb2b.ru/
- https://metallb2b.ru/o-platforme
- https://metallb2b.ru/kak-eto-rabotaet

Disclosed facts:
- Buyer specifies lines and conditions; suppliers submit full or partial offers by line and available quantity.
- Comparison is explicitly described as being for the same positions.
- Incomplete offers are not presented as full alternatives to the entire RFQ.
- Buyer can allocate one line or split a requested quantity across multiple suppliers; unallocated balance remains open.
- Price, quantity, VAT, delivery, lead time and payment are compared.

Not disclosed:
- No public evidence of an AI technical matching model or automatic canonicalization algorithm.

What to learn:
- Keep technical matching separate from commercial allocation.
- Compare offers only after the offer is attached to the correct RFQ line.
- Quantity coverage and supplier split are first-class objects, not just offer ranking.

## 6. Ferritich: AI extraction and supplier discovery, not proven engineering matching

Primary sources:
- https://ferritich.ru/
- https://ferritich.ru/automation/index.html

Disclosed facts:
- AI agent extracts product positions from RFQs.
- It searches relevant suppliers through Metallopoisk and transfers supplier/company/contact results into Bitrix24.
- Supplier replies are linked back to the deal.

Not disclosed:
- Attribute-level comparison, canonical product matching, exact-vs-analogue validation, tolerances, material/standard rules or a matching benchmark.

What to learn:
- Separate sourcing and supplier-contact automation from product identity matching.

## 7. МБС.НСИ: catalogue normalization and duplicate detection

Primary sources:
- https://mbsgroup.ru/nsi/
- https://mbsgroup.ru/blog/zagruzka-nomenklatury-iz-lyubyh-formatov/

Disclosed facts:
- Normalizes supplier price lists and catalogue descriptions.
- Uses fuzzy matching and vector search to identify duplicates and suggest canonical product cards.
- Extracts data from multiple document formats and links supplier items to RFQ and reference nomenclature.

What to learn:
- Add catalogue deduplication and canonical-card management as a distinct subsystem.
- Keep a review queue for uncertain links.
- This is adjacent procurement NSI functionality, not a metal-specific engineering equivalence proof.

## 8. Nyoka: pattern matching on chemistry and quality

Primary source:
- https://nyoka.ru/cases/metallurgy-pricing/

Disclosed facts:
- Metallurgical producer compared batches of ferroalloy products from competitors.
- ML pattern matching used chemical composition, fraction and quality indicators.
- Product nomenclature normalization and a unified reference directory were used.
- Vendor reports weekly price-comparison work reduced from several days to 30 minutes.

What to learn:
- For materials where chemical composition and quality ranges define equivalence, model numeric composition as typed fields and ranges, not as prose similarity.
- Use domain-specific feature vectors and tolerance/range comparisons.

Limitations:
- This is a specialized ferroalloy pricing case, not a general steel-product catalogue matching engine.
- Public material does not disclose model family, metrics or thresholds.

## Comparative table

| Competitor/case | Publicly disclosed matching approach | Data/labels | Main strength | Main unknown |
|---|---|---|---|---|
| Platferrum | Russian BERT classifier → embeddings → cosine nearest neighbours | 30k reference cards, 120k linked supplier cards; ~4k RFQ texts | Real metal-specific supervised identity matching | Hard technical validation after candidate retrieval |
| Panfilov | Exact SQL + full-text + vector search in parallel; business-rule rerank | Not disclosed | Best transparent hybrid search architecture | Weights, thresholds, benchmark |
| Sortium | AI extraction + catalogue autoverification by GOST | Not disclosed | Metal RFQ workflow and catalogue UX | Actual algorithm/model |
| ИИсчёт | AI normalization + hybrid search over uploaded price list | Vendor claims 2,500 test queries, 99.4% | Private catalogue mapping and unit checks | Model and metric methodology |
| MetallB2B | Same-line offer comparison and partial quantity allocation | Live platform workflow | Commercial offer comparability | Technical matcher not disclosed |
| Ferritich | LLM extraction + supplier search via Metallopoisk | Not disclosed | Supplier discovery and CRM workflow | Product equivalence algorithm |
| МБС.НСИ | Fuzzy matching + vector search + canonical cards | Not disclosed | Deduplication and supplier catalogue normalization | Engineering validation |
| Nyoka | ML pattern matching on chemistry/fraction/quality | Not disclosed | Numeric quality-feature matching | Model details and broader product coverage |

## What this means for SAAS

The best architecture is a combination of the strongest disclosed elements, not a clone of one vendor:

### Stage 1 — supplier catalogue identity learning (Platferrum lesson)
- Canonical product catalogue per organization/tenant.
- Keep raw supplier descriptions and parsed attributes.
- Persist reviewed links between supplier rows and canonical products.
- Train or fine-tune a multilingual/Russian bi-encoder or classifier from those positive links and hard negative examples.
- Use cosine similarity or ANN only to retrieve candidate identities.

### Stage 2 — parallel hybrid retrieval (Panfilov lesson)
- Exact structured SQL filters.
- PostgreSQL full-text/BM25.
- Fuzzy/alias search.
- Optional vector retrieval.
- Merge candidates; initially test RRF and transparent weighted scoring.

### Stage 3 — hard engineering validation (SAAS differentiator)
- Typed attributes by product family.
- Known critical mismatch => REJECTED for exact match.
- Missing critical field => INCOMPLETE.
- Fully verified match => EXACT.
- Only versioned, explicitly approved substitution rules can create an analogue.
- Semantic similarity must never override grade, standard, manufacturing method, geometry, tolerance or coating constraints.

### Stage 4 — commercial optimization (MetallB2B lesson)
- Keep technical identity separate from supplier offer.
- Compare quantity coverage, price, VAT, city, delivery, lead time and payment only for technically admissible offers.
- Split RFQ lines and quantities across suppliers where useful.
- Preserve remaining uncovered quantity.

### Stage 5 — learning loop (Platferrum + human review)
- Every correction should be captured as a labelled pair: query, candidate, field values, chosen canonical item, rejection reason, reviewer and timestamp.
- Generate hard negatives that differ by one critical field (e.g. seamless vs ERW, Ст20 vs 09Г2С, GOST variant, 57x3.5 vs 57x4).
- Evaluate exact-match precision and false-exact rate, not only semantic similarity or top-1 accuracy.

## Immediate implementation recommendation

1. Do not replace the current SAAS NestJS/PostgreSQL architecture.
2. Build a benchmark from actual sanitized Magic Metal RFQs and supplier catalog rows.
3. First implement typed field extraction, SQL exact search and hard technical validation.
4. Add full-text and fuzzy search; measure recall.
5. Add embeddings trained or fine-tuned on reviewed supplier-to-canonical links.
6. Add reranking only if it improves held-out Recall@K/nDCG without increasing false exacts.
7. Add analogue matrices for grade substitutions, cutting/length and other domain rules with source, version, validity and approval.
8. Never report a vendor's marketing accuracy as SAAS accuracy; benchmark our own data.

## Source and confidence note

All competitor algorithm details above are limited to what is publicly disclosed in the cited pages and technical case studies. Marketing statements and reported time/accuracy gains are not independently validated unless explicitly stated otherwise. The research does not claim access to private source code, models or databases.
