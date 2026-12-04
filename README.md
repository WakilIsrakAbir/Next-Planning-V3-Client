# Next Planning V3 Client

Web app of Next Planning V3 (Textile Planning Solution): department planning with the universal order page, tracking, reports,
Planning & Production Info, load calculation, data management (including the Plan Check List) and the Batch Plan module.
Next.js 16 (App Router) + React 19 + Tailwind CSS 4 + daisyUI 5.
It talks to the Next Planning V3 Server REST API.

## Where things live

| You are looking for                          | Look in                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------ |
| The URL of a page                            | `src/app/` (routes only; each `page.tsx` renders one feature screen)     |
| A page's code                                | `src/features/<feature>/<page>/components/<Name>Screen.tsx` + its parts  |
| A page's constants, helpers, data loading    | the same folder's `lib/`; its types in `types.ts`; its hooks in `hooks/` |
| Code shared by the pages of one feature      | `src/features/<feature>/lib/` or `components/` (e.g. `planning/lib/`)    |
| Sidebar menu (items, permissions)            | `src/components/layout/sidebar/sidebar-menu.tsx`                         |
| Shared UI (spinners, pagination, theme)      | `src/components/ui/`                                                     |
| App-wide React hooks                         | `src/hooks/` (`use-fit-rows`, `use-unsaved-changes`)                     |
| App-wide helpers (API client, dates, ...)    | `src/lib/`; shared types in `src/types/`                                 |
| Order page planning & sequence rules           | `src/features/planning/lib/` (`order-plan-logic.ts`, `dept-plan-logic.ts`, `plan-sequence.ts`) |
| Batch Plan module                            | `src/features/batch/` (own layout, see [docs/batch-module.md](docs/batch-module.md)) |
| Tests                                        | `tests/` (see [Tests](#tests))                                           |

## Getting started

```bash
npm install
cp .env.example .env.local   # NEXT_PUBLIC_API_URL = the server URL, e.g. http://localhost:5000
npm run dev                  # http://localhost:3000
```

| Script          | What it does                               |
| --------------- | ------------------------------------------ |
| `npm run dev`   | Development server                         |
| `npm run build` | Production build                           |
| `npm start`     | Serve the production build                 |
| `npm run lint`  | ESLint                                     |
| `npm test`      | Tests (vitest, jsdom), see [Tests](#tests) |

> This Next.js version differs from older ones; read `node_modules/next/dist/docs/` before changing framework code
> (see `AGENTS.md`).

## Project structure

```
src/
  app/                       Routes only. Each page.tsx is thin and renders a feature screen.
    (auth)/login             Sign-in
    (dashboard)/             Signed-in area (layout with Sidebar + Header)
      dashboard, planning/[dept]/[orderNo], plan-filter, tracking, tracking-filter, tracking-report,
      reports/{[dept], order-status, product-info, planning-prod-info}, load-calc,
      management/{upload, atlas-monitor, plan-check-list, users, setup/{dropdowns, dyeing-mc, flat-allowance, unit}},
      batch/{plan, card, report}
    globals.css              Tailwind / daisyUI setup and theme tokens
  features/
    auth/                    Login
    dashboard/               Dashboard
    planning/
      lib/                   Shared by the planning pages: order-plan-logic, dept-plan-logic, plan-sequence, planning-cache
      list/                  Department plan list (DepartmentPlanningScreen)
      order-page/            Universal order page (OrderPlanningScreen, PlanSection, DeptPlanSection, DeptPlanRow, ...)
      guide/                 Checkpoint & Planning Guide card (component, hook, rules, API)
    tracking/
      tracking/              Plan vs Actual tracking (TrackingScreen + toolbar, filters, table, row)
      tracking-report/       Tracking Report
      ott-board/             OTT Board popup
    filters/
      components/, lib/      Shared by both filter pages (UnitMultiSelect, unit-filter)
      plan-filter/           Plan Filter
      tracking-filter/       Plan Vs Actual Tracking Filter
    reports/
      department/            Department report
      order-status/          Order Status
      product-info/          Product Info
      planning-prod-info/    Planning & Production Info (with its A4 print engine in print/)
    load-calculation/        Load Calculation
    management/
      upload/, atlas-monitor/, plan-check-list/, dropdown-setup/, users/
    batch/                   Batch Plan module: api/, store/, lib/, components/ (docs/batch-module.md)
  components/
    layout/                  App shell: Header, sidebar/ (sidebar-menu.tsx, Sidebar, SidebarGroup, SidebarLink, SidebarProfile)
    ui/                      Shared UI: spinners, pagination, theme toggle
  hooks/                     App-wide React hooks: use-fit-rows, use-unsaved-changes
  lib/                       App-wide helpers: api-client, shared-request, constants, data/date utils, cn(), page-title,
                             unsaved-changes (the leave-guard store)
  types/                     Shared TypeScript types (order, user)
docs/                        Module documentation (Batch Plan module, order planning page)
tests/                       Vitest tests (npm test); excluded from tsconfig.json, so next build never compiles them
```

Every page folder (and a single-page feature) has the same inside:

- `components/` - the `<Name>Screen.tsx` a route renders, plus its parts (tables, toolbars, filter bars, modals, cards).
  The Screen keeps the state and effects and composes the parts; the parts get what they need via props.
- `lib/` - constants, pure helpers, data loading and module-level caches (no React).
- `hooks/` - React hooks of that page, if any.
- `types.ts` - types shared by the page's files, if any.

Conventions:

- Import with the `@/` alias (`@/features/...`, `@/lib/...`); routes import a feature's screen, features never import
  from `app/`.
- Style with Tailwind utility classes in the components. Colour tokens shared by a module live in `globals.css`
  (`@theme`), e.g. the `batch-*` colours, which switch automatically in dark mode.
- API calls go through `src/lib/api-client.ts` (adds the token and the server URL).

## Order planning page

`/planning/<dept>/<orderNo>` shows the plans of several departments of one order, each in its own section: the route
department's section(s) first, then Knitting, Dyeing, Delivery Floor and Delivery Lock; YD and Finishing only on their own
pages. Each section has its own Save; the header Save Data saves every section with unsaved changes in one
`POST /api/orders/save-plans`, then the Planning Guide. Sections of other departments are editable by Admin only. The planning
rules combine V2 compatibility checks with the 5-stage Departmental Planning Sequence (`Knitting -> YD -> Dyeing -> Delivery Floor -> Delivery Lock`, Rules 2.1–2.4 across dates, calendar `min`/`max`, and forward/backward Plan Types for all roles including Admin) and are verified by both `tests/c2/sequence-validation.test.tsx` and the golden master (`SEQ-01..SEQ-07`). A save refused because someone else
changed the plan (409) shows "Load latest" / "Save mine anyway"; unsaved work is guarded and backed up in sessionStorage.

Code: `src/features/planning/order-page/` (`components/OrderPlanningScreen.tsx`, `PlanSection.tsx`, `DeptPlanSection.tsx`,
`DeptPlanRow.tsx`, `OrderGeneralInfo.tsx`; `lib/order-page-*.ts`) and `src/features/planning/lib/` (`order-plan-logic.ts`,
`dept-plan-logic.ts`, `plan-sequence.ts`, `planning-cache.ts`). See
[docs/order-planning-page.md](docs/order-planning-page.md).

- **Check Point & Auto Plan Guide** (`src/features/planning/guide/`: `components/PlanningGuideCard.tsx`,
  `hooks/use-planning-guide.ts`, `lib/plan-guide.ts`, `lib/plan-guide-api.ts`) & `order-page/lib/auto-plan-fill.ts`: per Booking Color, editable Yarn Date and Yes/No Check Point criteria computing live Auto Plan dates (Rules 01.1–05 with Qty Setup & Check Point Setup, including Rule 02 All-No Start & End days fallback, default +7/+7d). Auto-fills Pending YD, Knitting, Dyeing, Delivery Floor & Lock rows with Plan Type kept at Select, and exempts Knit-YD Post colors from Knitting `Start >= Yarn Date` checks.
- **Plan Check List & Qty Setup** (`/management/plan-check-list`; `PlanCheckListScreen.tsx`, `QtySetupPanel.tsx`,
  `lib/plan-check-list.ts`, `lib/qty-setup.ts`, `lib/setting-store.ts`): tabbed setup for Check Point criteria (including the synchronized per-row *If Check Point all Criteria is No — Start & End (days)* column with `Rule 02` footer) and Booking Qty (kg) tier offsets (edited by Admin or users with `menus.dataManagement.planCheckList`), with `Add`, `Reset to Standard`, `Save Changes`, `409` reload recovery, and shared client caching.
- **Plan Vs Actual Tracking & Tracking Filter** (`/tracking/[dept]`, `/tracking-filter/[dept]`): `Attach 01` Criteria-row structure (`Plan Date`, `Criteria (Start or End)`, `Actual Date`, `Result`, per-milestone `Fail Reason` & `Related Dept.`), `TrackingCriteriaSelect` multi-selection (`Start`, `End`, or both), Plan/Actual date range filtering, and Excel export across YD, Knitting, Dyeing, Delivery (Floor) & Delivery (Lock) (`tests/tracking/tracking-attach01.test.tsx`).
- **Leave guard** (`src/lib/unsaved-changes.ts`, hook `src/hooks/use-unsaved-changes.ts`): pages register their unsaved work; Sidebar links, Sign Out, the order
  page's Back and closing the tab then ask first ("Unsaved changes in: ... Leave without saving?").

## Batch Plan module

`src/features/batch/` has its own layers (`api/`, `store/`, `lib/`, `components/`); see
[docs/batch-module.md](docs/batch-module.md).

## Tests

`npm test` (vitest, jsdom, Testing Library) runs everything in `tests/`. The tests use a mocked server and never the
network or a database. `tsconfig.json` excludes `tests/`, so `next build` never compiles them; `npx tsc -p tests/tsconfig.json`
type-checks them. `vitest.config.ts` sets `TZ=Asia/Dhaka` and `NEXT_PUBLIC_API_URL=http://api.test`. Node
`^22.22.2 || ^24.15.0 || >=26` is needed (jsdom 30).

- **Golden master** (`tests/golden/`): the old order page's behaviour, recorded rule by rule for every department as Admin
  and as a non-admin user (toasts, prompts, requests, and every cell's value, lock and title). Compare mode is the default:
  every run must match the recordings byte for byte. `tests/golden/RULES.md` maps each rule to its scenarios.
  - Synthetic fixtures are committed in `tests/fixtures/synthetic/` (built by `node tests/tools/build-synthetic-fixtures.mjs`),
    their recordings in `tests/golden/synthetic/`.
  - Real-data fixtures and their recordings are local only and gitignored: `tests/golden/local/`, extracted by
    `node tests/tools/extract-local-fixtures.mjs` from the local test MongoDB (it refuses anything but
    `mongodb://127.0.0.1:27099`). Without them that suite is skipped.
  - `GOLDEN_RECORD=1 npx vitest run tests/golden` re-records (and rewrites `RULES.md`). Re-record only for a deliberate rule
    change agreed with the users (V2 shares the data), never to make a refactor pass, and review the JSON diff first.
- `tests/c2`, `tests/c34`, and `tests/tracking`: the universal order page (`sequence-validation.test.tsx` for Rules 2.1–2.4, concurrency, guard, backup), the Planning Guide card, and `Attach 01` Plan vs Actual Tracking / Tracking Filter suites; `tests/plan-guide`,
  `tests/plan-check-list` and `tests/unsaved`: the guide logic and card, the Plan Check List page, the leave guard.

Details: [docs/order-planning-page.md](docs/order-planning-page.md#tests). Batch Plan module:
[docs/batch-module.md](docs/batch-module.md).

## Deployment

Vercel, from the `main` branch. Set `NEXT_PUBLIC_API_URL` to the deployed server URL.
