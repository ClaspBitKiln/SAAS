# MVP execution status — 2026-12-14

This block supersedes stale dates/status claims below when they conflict. `main` was checked against GitHub on 2026-12-14; current HEAD is `d4309bcde2f21abdb4826d025a6cb1bfa692b19d` (2026-10-21).

## Verified state

- The request-to-quote Golden Path is documented as implemented: intake/review → deterministic XLSX/CSV pricing → PDF proposal → email send tracking/delivery path → follow-up → outcome → timeline. Main CI at HEAD: `build-test` and `web-build` succeeded; `repair` was skipped.
- Deterministic pricing import and reviewed file/text intake are documented as merged. This does **not** prove that live E-Metall catalogue search or production data quality is complete.
- The production website-to-SaaS intake is **not merged**. Issue #41 and draft PR #42 track the Magic Metal website gateway. PR #42 checks passed on its current head, but its branch is 20 commits ahead and 9 behind main. Review found a race in marker-based idempotency: concurrent retries can both pass the lookup and create duplicate requests. A review note was posted to PR #42. Do not merge until the branch is updated from main, idempotency is made atomic, and CI passes again.
- PR #43 is a major NestJS 10 → 12 upgrade. It is not required for MVP and must not be merged as part of this delivery slice.
- The A6 real-manager pilot remains unproven in repository evidence. No new modules should be started before the production path is verified with a real manager.

## Active MVP execution order

1. **Close the website lead intake gap**: finish PR #42 safely (rebase/update from main; atomic deduplication keyed by organization + source + externalLeadId; concurrent retry integration test; CI green). Keep inbound requests in `DRAFT`; no automatic customer email.
2. **Configure production integration secrets** outside Git: matching `SITE_INGEST_TOKEN` / `SAAS_SITE_INGEST_TOKEN`, and the correct stable organization UUID on both sides. Never put secrets in repo, issue, or chat.
3. **Run production smoke with a controlled test lead**: confirm one request appears in the correct organization, duplicate retry returns the same request, source payload is retained, and no customer-facing message is sent.
4. **Complete A6 pilot**: one real manager completes the request → price → PDF → send → follow-up → outcome path without help; record elapsed time and the three feedback answers in Obsidian.
5. Only after these gates, decide whether the next increment is live E-Metall search/coverage or a narrowly scoped CRM improvement. Do not start telephony, messengers, broad AI, billing, or broad CRM import now.

## Scope guard

For the first metal-procurement workflow, keep product matching and pricing deterministic and human-reviewable. Prioritize seamless and ERW pipe categories as previously narrowed. Do not claim a supplier price, stock, grade, standard, or technical property unless supported by source data and visible provenance.

---

# NEXT — единственный источник истины

Читают: Cursor (исполнение) + Claude (руководство). Доказательства → `docs/EVIDENCE/`. Стратегия → `docs/DECISIONS.md`.

---

CURRENT (обновлено 2026-07-29)

**Кодовый Golden Path завершён:** заявка → проверка распознавания → детерминированная
расценка из XLSX/CSV → PDF-КП → подтверждённая отправка по SMTP → follow-up →
результат → хронология. Последние этапы: PR #33–#38, `main` = `1e26718`.

**Активный шаг A6 (Founder, без нового кода):** один реальный менеджер проходит
production-путь без помощи; записываются базовое время и ответы на 3 вопроса.

**Не начинать до пилота:** новые модули, R5–R6 рассылки поставщикам, мессенджеры,
телефония, AI-решения по цене/риску и полная загрузка CRM на 17 752 строки.

**Внешняя настройка:** SMTP-код готов, но реальные письма возможны только после
добавления `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
в Railway. Секреты не хранить в git/документации/чате.

STATUS (предыдущий шаг)
✅ **Ответственный менеджер — DONE** (CI_GREEN 2026-07-04, run #91, `293763e`; evidence `STEP_2026-07-04_OWNER_USER.md`). Railway redeploy авто; проверка прода — ниже.

Объём изменений (Claude, файловые правки, локальный прогон невозможен — песочница без VM):
- API: schema.prisma (+ownerUserId на Company/Contact + индексы) · миграция `20260704120000_owner_user` · entities (+assign через updateDetails) · commands (+ownerUserId, +currentUserId) · handlers (+resolveOwnerUserId: ACTIVE membership в org, иначе 'Owner not found'; default = создатель) · DTOs (+@IsUUID optional; response +ownerUserId) · controllers (+404 mapping) · repositories · modules (+MembershipsModule)
- e2e: `company-owner.e2e-spec.ts` (default=creator · assign коллеге · cross-org 404 · unset null) · `contact-owner.e2e-spec.ts`
- Web: `use-org-members.ts` (hook: ACTIVE участники) · contacts/companies: select «Ответственный», отображение в списках · ru.ts (+owner/noOwner/ownerShort)
- Проверено статически: все callsites `create()`/`rehydrate()` совместимы (grep), паттерн 1:1 с PR #12.

## Спецификация: ответственный менеджер

Паттерн полностью повторяет Contact→Company link (PR #12):
1. **Prisma:** `ownerUserId String? @db.Uuid` + index — на Company И Contact. Миграция по образцу `20260702150000`.
2. **Domain:** поле + `assignOwner()` в обеих entity; событие `*.owner.changed`.
3. **Валидация (org-scope!):** ownerUserId должен иметь Membership в организации (аналог `resolveCompanyId` → `membershipRepo.findByUserAndOrganization`); чужой/несуществующий → 404 'Owner not found'.
4. **Default:** при создании ownerUserId = текущий пользователь (из JWT), если не передан.
5. **DTO:** create/update `@IsUUID @IsOptional ownerUserId`; `null` снимает; response включает ownerUserId.
6. **Web:** в формах Company/Contact select «Ответственный» (список membership'ов org — endpoint team уже есть); default текущий; колонка в списках.
7. **e2e:** default=creator · назначение члену org · cross-org user → 404 · unset null.
DoD: CI_GREEN · prod smoke · BUILD_STATUS/EVIDENCE · отчёт.

ПОСЛЕ этой фичи (порядок из docs/102): Tasks P1 (тип/дедлайн/«Сегодня») → дубли-предупреждение P2 → Deal pipeline P2.

INPUT
MVP CRM-ядро закрыто и изолировано (Claude review PASS): Contact + Company + Notes + Search + Call + Request scaffold, prod LIVE.

OUTPUT
Один реальный B2B-менеджер прошёл в prod Register→Login→Contact→Note→Search→Company без помощи; фидбек записан.

DONE WHEN
Activation достигнута (signup→login→≥1 contact) + 3 ответа фидбека записаны в Obsidian `Memory/SAAS/`.

OUT OF SCOPE (до фидбека)
Deal pipeline · AI · Activity timeline · counterparty-check · RBAC · Communications/мессенджеры · UX-полировка (debounce/phone/company-search/FTS)

## Задания Cursor (по порядку, DECISIONS 2026-07-03)

### 1. PROD CLEANUP — **DONE** (2026-07-03, evidence `STEP_2026-07-03_PROD_CLEANUP.md`)

### 2. UNFREEZE: Contact→Company link — **CLAUDE REVIEW: PASS** (2026-07-03, afbea50)

Проверено Claude по диффу `main...feat/contact-company-link`:
- ✅ org-scope: `resolveCompanyId` → `companyRepo.findById(companyId, organizationId)`, cross-org → 404 (не раскрывает существование)
- ✅ back-compat: `companyId` nullable/optional; `null` снимает связь, `undefined` не трогает
- ✅ DTO: `@IsUUID @IsOptional`; response включает companyId
- ✅ e2e: same-org link + unlink + cross-org create/update → 404
- ✅ миграции: baseline `051451_local` НЕ содержит companies → конфликта с `140000_company` нет; порядок 051451→140000→150000 валиден для CI `migrate dev`
- ℹ️ non-blocking: baseline не содержит requests/contact_notes (CI доберёт auto-diff) — консолидировать при TD-006

**Условия merge:**
1. ✅ **F-014 fix (DONE 2026-07-03):** `apps/api/.env` → localhost; prod scan+cleanup — evidence `STEP_2026-07-03_F014.md`. e2e-auth tenants: 0; smoke-1782992706 removed; MagicMet untouched.
2. ✅ **CI_GREEN на PR #12** (2026-07-03: `api` on pull_request — build-test ✓, web-build ✓; подтверждено Claude по скрину Checks).

✅ **MERGED 2026-07-03 (Founder, добро Claude):** PR #12 → main `e135e41`, 2 checks passed, ветка удалена.

✅ **Prod smoke (2026-07-03):** Railway redeploy OK — `/health`, OpenAPI `companyId`, contacts JS bundle. Evidence `STEP_2026-07-03_CONTACT_COMPANY_PROD.md`.

### 3. RU UI — **DONE** (CI_GREEN 2026-07-03, `ddda7b8` + `9037517`, run #89)
Локализовать web UI на русский: меню (Dashboard→Панель, Contacts→Контакты, Companies→Компании, Calls→Звонки, Requests→Заявки, Team→Команда), формы register/login/set-password, страницы контактов/компаний/заявок, кнопки/плейсхолдеры/ошибки валидации.
Просто и без боли: без i18n-фреймворка — статичные русские строки (или один `ru.ts` словарь). EN не сохранять. Код/API/БД остаются английскими.
DoD: в UI нет видимых английских строк на happy path · web-build CI_GREEN · redeploy · скриншот-проверка Founder.

✅ **Независимая проверка Claude (2026-07-03):** prod `/login` отдаёт русский UI («Войдите в рабочее пространство», «Пароль», «Войти») — redeploy подтверждён снаружи. Флейк run #88 зафиксирован как F-015 (KNOWN_FAILURES, RCA при рецидиве).

Очередь Cursor пуста — все 3 задания DONE. **Примечание 2026-07-03: у Cursor исчерпаны токены** — не блокирует: активный шаг за Founder, кода в очереди нет.

**Активный шаг (Founder, без кода):** скриншот-проверка RU UI в prod (login → контакты → форма с select компании) → отправить приглашение менеджеру (Кирилл m2 / Артём m5) → watch-session → фидбек в Obsidian `Memory/SAAS/07_ФИДБЕК_ПЕРВЫЙ_ПОЛЬЗОВАТЕЛЬ.md`.

---

## MVP прогресс (всё DONE, prod)
Platform+Auth · Contact+Notes+Search · Company CRUD+search (`fab5d9f`, run #78) · Call+Request scaffold. Изоляция: org-scoped repos + e2e cross-org — проверено Claude.

## Turnkey: первый пользователь (шаги Founder)
1. **Pre-flight (сам, 5 мин)** на web-URL: Register→Login→создать контакт→заметку→найти поиском→создать компанию с ИНN→найти. Убедиться, что путь не сломан.
2. **Выбрать человека:** один реальный менеджер, кто каждый день звонит/ведёт контакты (напр. MagicMet: Кирилл m2 / Артём m5). Не founder, не разработчик.
3. **Дать ссылку** web-URL + задача: «зарегистрируйся, добавь 3 своих реальных контакта, после звонка добавь заметку, найди контакт поиском».
4. **Смотреть 15 мин** (живой watch-session или скринкаст), молча отмечать, где спотыкается.
5. **3 вопроса:** (1) что было непонятно? (2) нашёл быстрее, чем в Excel/телефоне? (3) пользовался бы каждый день — почему нет?
6. **Записать** ответы в Obsidian `Memory/SAAS/` → Claude обновит DECISIONS/приоритет по фидбеку.

## Prod
web https://web-production-e22e3.up.railway.app · api https://api-production-7f43a.up.railway.app · `/health` ok

BLOCKERS
Founder: выбрать одного реального менеджера и провести A6 watch-session.
Для реальной e-mail-отправки: настроить корпоративный SMTP в Railway.
Это внешние шаги; они не должны блокировать локальную разработку или CI, но до
пилота новая продуктовая функциональность не выбирается.

## Примечание (док↔код) — RESOLVED 2026-07-03
Claude подтвердил: связка Contact→Company частично внедрена (schema+migration+e2e+UI), но не закоммичена и не проверена CI → статус UNPROVEN. Решение: изолировать в ветку (см. chore выше), не расширять до фидбека.
