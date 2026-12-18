# Gap analysis: from design converter to enterprise Power Apps builder

Status: roadmap approved 17 December 2026, SharePoint first. Phase 0 is done except the canvas authoring MCP trial (see below).

## Summary

Today the converter is very good at the **look** of an app: screens, layout, responsive sizing, controls, components, theme, navigation, accessibility and a whole-app `.msapp` that opens in Studio with zero formula errors. It does almost nothing about the **substance** of an app: no data sources, no connectors, no forms that save, no logic beyond navigation, and no ALM (solutions, environment variables, connection references). A maker still spends most of the build in Studio after the import.

The biggest gap, and the one with the most value, is data. The biggest risk is that Microsoft does not document how a canvas app stores SharePoint and other connector data sources, so that work must start from real Studio exports, not guesses.

## How this was checked

- Read the README, `src/core` (convert, classify, msapp, applayout, components, modern, databind, checklist, a11y, designcheck, variables, rest), the plugin, the web app and the CLI.
- `npm test`: all suites pass (core, design check, phase 2, data/theme/a11y, plugin smoke, controls).
- `npm run fidelity`: passes, no frame worse than baseline. Every corpus frame has 100% of layers within 2 px; pixel difference ranges from 0.03% (dashboard) to 6.71% (Login Version 6).
- Microsoft Learn, for current facts on canvas source code, data source environment variables, solutions and the new canvas authoring MCP server (links at the end).

## What a canvas build involves, and where the converter stands

Legend. **Support**: Yes, Partial, No. **Effort**: S (up to a day), M (2 to 4 days), L (1 to 2 weeks), XL (more). **Risk**: how likely the work fails in real Studio or depends on undocumented formats.

### 1. App settings

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| App name | Yes | `msapp.ts` (Properties, PublishInfo) | | | |
| Description | No | | S | Low | Field exists in solution metadata; for `.msapp` needs a Studio export check |
| App icon, icon colour, background colour | No | template `PublishInfo.json` has `IconName`, `IconColor`, `BackgroundColor`, `LogoFileName` | S to M | Med | Custom logo needs the logo file inside the `.msapp`; colour and built-in icon are simple |
| Device, size, orientation, responsive or fixed | Yes | `applayout.ts` | | | |
| Theme (classic `PowerAppsTheme`) | Partial | `msapp.ts` always writes `PowerAppsTheme` | M | Med | Modern theme from Figma colours (`References/ModernThemes.json`) not generated |
| Start screen | Yes | `App.StartScreen` | | | |
| App.OnStart | Partial | only `Set(gblThemeMode, …)` | S | Low | Needed later for data, collections, user profile |
| App.Formulas (named formulas) | Yes | `variables.ts`, `formulas.ts` | | | |
| User defined functions | No | | S | Low | Useful for shared validation and formatting |
| App.OnError, ConfirmExit | No | | S | Low | Enterprise apps want a global error handler and unsaved-changes prompt |
| Locale | No | template fixed `en-US` | S | Low | |
| Feature flags (delayed load, etc.) | Partial | inherited from the blank template | | | Fine as is; review once data arrives |

### 2. Screens and navigation

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Screens, unique names, several at once | Yes | `convert.ts` `planScreenNames` | | | |
| Navigate, Back, Launch from prototype clicks | Yes | `convert.ts` | | | |
| Screen transitions | Partial | always `ScreenTransition.None` | S | Low | Map Figma smart animate / dissolve / slide |
| Overlays and modals | Yes | phase 2 | | | |
| Scroll-to, swap overlay | No | warnings only | M | Low | |
| Screen OnVisible, passing context to a screen | No | | M | Low | Needed for detail screens (`Navigate(Detail, None, {locItem: ThisItem})`) |
| Deep links (`Param()`) | No | | S | Low | |
| List, detail and edit screen pattern | No | | L | Med | The core of most business apps; depends on data |

### 3. Controls

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Label, button, text input, dropdown, combo box, date picker, check box, toggle, radio, slider, rating, image, rectangle, HTML text, gallery, container | Yes | `classify.ts`, `convert.ts` | | | Versions from real Studio exports (Classic/CheckBox@2.1.0 still a guess) |
| Modern (Fluent) versions of the inputs | Yes | `modern.ts` | | | |
| Built-in Icon control | No | icons become SVG images | S | Low | SVG is pixel exact; Icon control matters only for colour-by-formula |
| Forms (Edit form, Display form, data cards) | Partial | `forms.ts`, `convert.ts` `dataForm`: frames named like a form become Edit or Display forms with a card per field | L | High | SharePoint person, lookup and Yes/No cards still to do |
| Data table, modern Table | No | | M | Med | Tables in designs become galleries now |
| Charts (column, line, pie) | No | | M | Med | Common on dashboards |
| Attachments, Add picture, Camera, Barcode scanner, Pen input | No | | M | Med | Needed for field and inspection apps |
| Timer, Video, Audio, PDF viewer, Map, Rich text editor, List box | No | | M | Low to Med | |
| Modern Header, Tab list, Spinner, Progress bar, Badge, Avatar, Link, Info button | No | | M | Med | Kits draw these; today they become plain shapes and labels |
| Control names and screen reader labels | Yes | `a11y.ts`, `controlName` | | | |

### 4. Components

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Canvas components with inputs and variants | Yes | `components.ts` | | | |
| Output and behaviour (event) properties | Partial | inputs only | M | Med | e.g. `OnSelect` raised from a component button |
| Component libraries (shared across apps) | No | | L | High | Library apps need Dataverse; import flow differs from apps |
| Code components (PCF) | No | | n/a | High | Out of scope for a design converter; reference only |

### 5. Data and connectors (largest gap)

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| `{Source.Field}` layer names | Yes | `databind.ts` | | | Names the table and columns but connects nothing |
| Galleries with sample rows | Yes | `convert.ts` | | | `Items` holds static rows with a "replace with Orders" note |
| Data checklist | Yes | `checklist.ts` | | | Lists every control still needing a formula |
| Choosing a connector and source | No | | L | Med | UI in web app and plugin, config file for the CLI |
| Data sources inside the `.msapp` | No | template `References/DataSources.json` is empty | L | High | See "The data source format problem" below |
| SharePoint lists | No | | L | High | Most common enterprise source |
| SharePoint document libraries | No | | M | High | Upload via Attachments or Power Automate |
| Dataverse tables | Yes (read) | Linked by display name; Studio rejects `DataSources` in `App.pa.yaml` on import (PA1022), so the maker adds the table once | M | Med | Choice, lookup and person columns shown and filtered the Dataverse way |
| SQL Server, Excel on OneDrive or SharePoint | No | | M | High | |
| Office 365 Users, Outlook, Teams | No | pa.yaml v3 `DataSources` type `Actions` with `ConnectorId` | M | Med | Profile, photo, send mail, post message |
| Custom connectors | No | | M | High | Needs the connector to exist in the environment |
| Gallery bound to data with search, filter and sort | No | | M | Med | Must stay delegable for SharePoint and Dataverse |
| Dropdowns from choice and lookup columns | No | | M | Med | `Choices([@List].Column)` |
| Person, lookup, choice, date, yes/no, currency column handling | No | | L | Med | Each column type needs its own control and formula |
| Save: SubmitForm, Patch, Remove | Yes | `forms.ts`: Patch and Remove with IfError and Notify from a screen of linked fields and Save, Delete and Cancel buttons | L | Med | SubmitForm with Edit form controls done too |
| Collections and local caching | No | | S | Low | |
| Delegation warnings | No | | M | Low | Design check could flag search/filter patterns that will not delegate |
| Create the SharePoint list from the design | No | | M | Med | Generate a PnP PowerShell / CLI for Microsoft 365 script or Graph call from `{Orders.Field}` names and inferred types |
| Sample data seeding | No | | S | Low | The design's sample rows are already known |

### 6. Logic and integrations

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Selection state for tabs and nav | Yes | phase 2 `locSel…` | | | |
| Button actions beyond navigation | No | | M | Low | Save, cancel, delete, refresh, sign out |
| Power Automate flows (`Run()`) | No | | L | High | Flow must exist; best paired with solutions |
| Loading and empty states | No | | S | Low | Spinner while data loads, "No items" in galleries |
| User profile (name, photo, email) | No | | S | Low | `User()` or Office 365 Users |
| Approvals, email notifications | No | | M | Med | Via Outlook or flows |

### 7. Media and assets

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Pictures inline or as media files | Yes | `assets.ts` | | | `.msapp` needs inline |
| Media files packed inside the `.msapp` | No | | M | Med | Would allow big photos without bloating formulas |
| Fonts | Partial | Power Apps has no custom fonts | | | Warnings already list substitutes |

### 8. Accessibility, localisation, offline

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Labels, focus, tab order, contrast | Yes | `a11y.ts` | | | Label `Role` (headings) not emitted: enum name unverified |
| Live regions for errors and status | No | | S | Low | |
| Several languages | No | | M | Low | Translation table plus `LookUp(Translations, Language() …)`; text pulled from the design |
| Right to left | No | | M | Med | |
| Offline | No | | L | High | `LoadData`/`SaveData` pattern, or Dataverse offline profiles |

### 9. ALM: solutions, environments, source control

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Whole-app `.msapp` | Yes | `msapp.ts` | | | Microsoft says the `.msapp` package alone does not support ALM |
| `Src/*.pa.yaml` source layout | Yes | `msapp.ts` | | | Same layout as Git integration and `pac canvas pack --layout SourceCode` |
| Solution package (`.zip`) holding the app | No | | L | High | Needs publisher, prefix, version; import needs a Dataverse environment |
| Environment variables (site URL, list ids, table names) | No | | M | Med | SharePoint list variables hold the list GUID, not its name |
| Connection references | No | | M | High | One per connector, bound on import |
| Deployment settings file per environment | No | | S | Low | JSON for `pac solution import --settings-file` and pipelines |
| Pipelines in Power Platform / Azure DevOps / GitHub Actions samples | No | | M | Low | Documentation and templates |
| App versioning and release notes | No | | S | Low | |

### 10. Security and governance

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| App checker clean | Partial | the rules the converter knows | M | Med | No automated run of Studio's checker |
| DLP awareness (business vs non-business connectors) | No | | M | Med | Can warn when a design mixes connectors that common policies split; the real policy needs admin APIs |
| Least-privilege data patterns | No | | S | Low | e.g. no hard-coded ids, filter by `User().Email` |
| Figma and Penpot tokens in the web app | Partial | kept in `localStorage` | S | Low | Offer session-only storage and a clear "forget" button; add a Content Security Policy |
| Application Insights telemetry | No | | S | Low | `App.InstrumentationKey` or connection string as an environment variable |
| Sharing and security roles | No | | n/a | | Done by admins in the environment; document it |

### 11. Product engineering

| Item | Support | Where today | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| Unit, schema, plugin and control tests | Yes | `test/` | | | |
| Fidelity harness | Yes | `test/fidelity.mjs` | | | Browser preview, not Studio itself |
| Tests on every pull request | No | tests run only in the Pages deploy on `main` | S | Low | Add a PR workflow running `npm test` and `npm run fidelity` |
| Automated Studio check | No | manual imports through the browser | L | Med | Microsoft's new canvas authoring MCP server can validate pa.yaml against a live Studio session (see below) |
| Lint and formatting | No | | S | Low | |
| Versioned releases, changelog, npm package | No | `package.json` 0.4.0, `dist/` committed | S | Low | |
| Figma plugin published to the organisation | Partial | `publish/PUBLISHING.md`, placeholder manifest id | S | Low | Needs Josh in Figma desktop |

## The data source format problem

This drives the order and the risk of the roadmap.

- Microsoft's public pa.yaml v3 schema (`test/schema/pa.schema.yaml`) has a `DataSources` section with two kinds: `Table` with a `TableLogicalName` (Dataverse) and `Actions` with a `ConnectorId` (action connectors like Office 365 Users). It has no shape for SharePoint lists, Excel or SQL tables.
- Inside a `.msapp`, data sources live in `References/DataSources.json` and connections in `Properties.json` (`LocalConnectionReferences`). Microsoft says these JSON files "aren't stable between save and load cycles" and are not documented.
- Even Microsoft's own AI authoring route adds connectors through Studio's Data panel, not through code.

So the plan for data is layered:

1. **Always works:** generate formulas that refer to the source by name (`Items = Filter(Orders, …)`, forms, Patch). Studio shows them as errors until the maker adds the data source, then they light up. The paste steps and checklist say exactly which source to add.
2. **Works where the format is public:** Dataverse tables and action connectors through `Src` `DataSources`.
3. **Works once proven against Studio exports:** SharePoint (and later Excel and SQL) entries in `References/DataSources.json` and `LocalConnectionReferences`, copied from a real app that uses them. Josh's "Approvals Canvas App" Git folder may already hold one. Each connector stays behind a "verified in Studio" flag until imported successfully.
4. **Solution route:** a solution package with environment variables and connection references, where SharePoint sources are defined by environment variables. This is the route Microsoft recommends for moving between environments, and it may avoid hand-writing the unstable JSON.

## Proposed roadmap

Ordered by value to a maker. One pull request per phase, each verified by importing into real Studio, keeping the fidelity check passing, with README updates and a "how to try it" section.

### Phase 0: Foundations (S to M), done

Done: tests on every pull request, app details (description, tile colour, language, App.OnError, App.ConfirmExit), tab-only token storage and a Content Security Policy, and the reference formats in `docs/STUDIO-FORMATS.md`, read from a real solution export with SharePoint lists, environment variables, connection references, Office 365 connectors, a flow and forms. Still to try: the canvas authoring MCP server, which needs .NET 10 and a live Studio session, so it moves to the start of Phase 1.


- Pull request CI: `npm test` and `npm run fidelity` on every PR.
- Reference exports: build a small app in Studio with a SharePoint list, a Dataverse table, Office 365 Users and Outlook, a form, and a flow; save its `.msapp` and solution `.zip` as test fixtures (private ones kept outside the public repo). Every later phase reads formats from these.
- Try Microsoft's canvas authoring MCP server as an automatic Studio validator for generated YAML.
- App settings: description, icon, colours, App.OnError, locale.
- Web app token storage: session-only option and a Content Security Policy.

### Phase 1: Data step, read (L)

Status: SharePoint lists done (link `{Source}` names to lists and column types in the web app, plugin and `--sharepoint`; galleries read the list with delegable search, dropdown filters, sort with a flip button, typed columns, loading dots and an empty message). The app file does not carry the connection: a list written into `DataSources.json` imports as "Not connected" even with a real connection id, so the maker adds each list once in Studio. Dataverse tables done the same way (choice shown with `Text`, lookups through the related row, choice filters and sorts on the server); Studio refuses a `DataSources` block in `App.pa.yaml` on import (PA1022), so the maker adds the table once too. Still to do in this phase: other connectors.

- A **Data** step in the web app and plugin (and a `--data data.json` file for the CLI): pick a connector (SharePoint list, Dataverse table, Excel, SQL, Office 365 Users, custom), enter the site and list or table, and enter or import its columns (paste, CSV, or the `{Source.Field}` names already in the design).
- Map design layers to columns, with the `{Source.Field}` names pre-filled.
- Galleries read real data with delegable search, filter and sort; labels in rows use the right formula per column type (choice, person, lookup, date, currency); dropdowns use `Choices()`.
- Data sources go into the `.msapp` where proven (Dataverse first, SharePoint once the reference export confirms the JSON); otherwise the app opens with clear "add the Orders list" steps.
- Loading and empty states for galleries.

### Phase 2: Forms and saving (L)

- Form designs become Edit and Display forms with data cards, or custom Patch forms when the design is free-form (the maker chooses).
- Validation from the design (required markers, field types), Save, Cancel, Delete, Notify, error handling.
- List, detail and edit screen pattern with context passed between screens.

Status: forms that save done with the design's own controls: linked fields show the item a gallery passes in, Save patches it (or creates one), Delete removes it, Cancel resets; errors and success show with Notify. Checked in Studio against a Dataverse table with no formula errors. Edit and Display form controls with data cards done too: a frame named like a form becomes Studio's Form or FormViewer, Save runs SubmitForm; checked in Studio against Dataverse Accounts (create, update, delete). Still to do: SharePoint person, lookup and Yes/No cards, and required-field checks (the logic tags work covers `[required]`).

### Phase 3: Solution-aware output (L)

- A solution `.zip` holding the app, with publisher name and prefix, version, environment variables for site URLs, list ids and table names, and connection references for each connector.
- A deployment settings file per environment (dev, test, prod) and sample pipeline steps.
- Verified by importing into a dev environment with Dataverse.

### Phase 4: SharePoint provisioning (M)

- Create the SharePoint list (or Dataverse table) the design needs: columns from `{Source.Field}` names with inferred types, as a script (PnP PowerShell or CLI for Microsoft 365) and optionally seeded with the design's sample rows.
- Optionally the SharePoint list form customisation (`SharePointIntegration`) from a form design.

### Phase 5: Logic and integrations (M to L)

- Button actions: Power Automate flows (`Run()`), send email (Outlook), post to Teams, user profile and photo.
- OnStart and OnVisible setup, collections, App Insights telemetry.

### Phase 6: Control coverage (M each)

- Built-in icons, charts, data table and modern table, attachments, camera, barcode, pen input, PDF viewer, map, rich text, timer.
- Modern header, tab list, spinner, progress bar, badge, avatar.
- Component output and event properties; component libraries.

### Phase 7: Languages, offline and governance (M to L)

- Translation table and `Language()`; right to left.
- Offline pattern for field apps.
- DLP-aware connector warnings, delegation warnings in the design check, automated app checker run.

## Decisions needed before building

1. Approve this order, or move something up.
2. Which data platform matters most first: SharePoint or Dataverse. Dataverse has the public format and is lower risk; SharePoint is more common.
3. A Power Platform environment with Dataverse for solution and Studio checks (the current one is the "JoshRitchieDev" default environment).

## Sources

- View source code files for canvas apps: https://learn.microsoft.com/power-apps/maker/canvas-apps/power-apps-yaml
- Source control for canvas apps (Git integration): https://learn.microsoft.com/power-platform/alm/git-integration/canvas-apps-git-integration
- Use data source environment variables in canvas apps: https://learn.microsoft.com/power-apps/maker/data-platform/environmentvariables-data-source-canvas-apps
- Environment variables overview: https://learn.microsoft.com/power-apps/maker/data-platform/environmentvariables
- Overview of connectors for canvas apps: https://learn.microsoft.com/power-apps/maker/canvas-apps/connections-list
- Create and edit canvas apps with AI code generation tools (canvas authoring MCP server): https://learn.microsoft.com/power-apps/maker/canvas-apps/create-canvas-external-tools
- pac canvas pack: https://learn.microsoft.com/power-platform/developer/cli/reference/canvas
