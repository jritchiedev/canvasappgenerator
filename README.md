# Figma to Power Apps

Turns Figma frames into Power Apps canvas app YAML that you paste straight into Power Apps Studio, keeping the layout, colours, fonts, corner radii, borders and auto layout of the design.

What sets it apart:

- **Figma variables become `App.Formulas`.** Every local variable (and any library variable the design uses) becomes a named formula such as `ColorPrimary = RGBA(37, 99, 235, 1);`. Collections with several modes (Light/Dark) get a `ThemeMode` switch, aliases stay linked, and every control property bound to a variable in Figma (fills, text colour, borders, radii, gaps, padding, font size and family, text, visibility) references the formula instead of a hard-coded value.
- **Pictures come along.** Either embedded in the YAML so they show the moment you paste, or exported as files named exactly as the YAML references them, ready for Media > Upload.
- **Prototype links work.** Figma "On click > Navigate to" becomes `Navigate(TargetScreen)`, "Back" becomes `Back()`, and "Open link" becomes `Launch(url)`.

**Try it in your browser: https://jritchiedev.github.io/canvasappgenerator/**

It has three front ends that share one converter:

- **Web app** (GitHub Pages): connect Figma with a personal access token and browse your team's folders and files, or connect Penpot, or open a `.sketch`, `.excalidraw`, plugin snapshot or saved Figma JSON file. Pick frames from thumbnails, convert, then copy each part with the paste steps beside it. Runs entirely in your browser. Folder browsing needs a token with read access to folders. Tokens stay in the browser tab unless you tick **Remember on this computer**, and the page only talks to Figma, Penpot, Google Fonts and, when you click Process, your process server (a Content Security Policy blocks anything else from running).
- **Figma plugin**: select frames in Figma, click Convert, copy, paste into Studio. No token needed.
- **Command line (`figma2pa`)**: converts a whole Figma file (or one node from a link) through the Figma REST API and writes `.pa.yaml` files.

## Fastest: the whole app in one file

Convert with **Output: Screen** and the web page, plugin and command line also give you a ready-made Power Apps app file (`<Figma file name>.msapp`) holding every screen, the App.Formulas from your variables, the pictures and App layout: Responsive. There is nothing to paste:

1. Plugin or web page: click **Download app**. Command line: the `.msapp` is written next to the YAML.
2. In Power Apps (make.powerapps.com), go to **Apps > Import app > From file (.msapp)** (older menus: **Open > Browse**) and pick the file.
3. Studio opens the app. Save it under the name you want, then wire up your data.

A click that goes to a frame you did not convert shows a short "Add the X screen" note instead of a broken formula, so the app opens with no formula errors. Tested in Studio: the sample design opens with zero formula errors, and `examples/FigmaOrdersTest.msapp` (a phone and desktop design) opens with both layouts and the responsive preview. The app file needs pictures embedded, so it is not made with Images = Media files.

How it works: the file is a blank app saved from Studio (`template/`, turned into code by `node tools-make-template.mjs`) plus the screens as `Src/*.pa.yaml` and a `packed.json` that tells Studio to load them, the same layout `pac canvas pack` produces.

## Finish the app on your process server (Process)

The **Process** button on the review screen sends the converted app to your process server, which runs Codex signed in with a ChatGPT account and the PowerLibs MCP server to check the YAML, fix errors and wire up the logic, keeping the layout. Then download or copy as usual. The server can run on any machine, such as a headless one in the office, and be used from any computer. Setup: [helper/README.md](helper/README.md).

## Before and after converting: design check and data checklist

- **Check design** (plugin; `--check` on the command line) scans the selected frames before you convert. It lists every warning a conversion would give (fonts Power Apps does not have, blurs, inner shadows, blend modes, stacked fills, overflowing content, links to frames you did not select…) plus layout problems only the designer can fix: repeated items that are not in auto layout (so they cannot become a gallery), wide text with a fixed width that will not reflow, pictures over 3000 px, and controls with no name. Each finding has a one-line fix, and in the plugin a click on a layer name selects that layer in Figma and zooms to it. The same findings, with links, show after **Convert**.
- **Data checklist** (plugin tab, `DataChecklist.md` from the command line and web page): every gallery, text input, dropdown, date picker, toggle, check box and button that still needs a data formula, with what to put in which property. Labels that show sample values from the design ($4.50, 12%, Dec 17) are listed too. Buttons that already navigate are ticked.
- **Control names** are predictable: a role prefix and the layer name in PascalCase, without repeating the role (`Button / Primary` → `btnPrimary`, `Remember toggle` → `tglRemember`). Buttons, inputs and other controls on generic layers (`Frame 12`) are named after their text (`btnAddNote`). The same file always gives the same names.

| Prefix | Control | Prefix | Control |
| --- | --- | --- | --- |
| `…Screen` (suffix) | screen | `gal` | gallery |
| `con` | container | `grp` | group / click wrapper |
| `lbl` | label | `htm` | mixed-style text |
| `btn` | button | `txt` | text input |
| `drp` | dropdown | `dte` | date picker |
| `chk` | check box | `tgl` | toggle |
| `img` | picture | `ico` / `vec` | icon / vector |
| `rec` / `shp` / `cir` | shapes | `lin` | divider |

## Quick start: Figma plugin

To make the plugin available to everyone in your Figma organization without importing a manifest, see [publish/PUBLISHING.md](publish/PUBLISHING.md).

1. Open the **Figma desktop app** (development plugins need it).
2. Menu > Plugins > Development > **Import plugin from manifest…** and pick `manifest.json` in this folder.
3. Select one or more frames, run **Plugins > Development > Figma to Power Apps**, click **Convert**.
4. In Power Apps Studio, in this order:
   1. Once per app: set up Settings > Display the way the plugin's steps say for your **App type** (orientation, size, App layout: Responsive or Scale to fit, lock orientation). The app file does this for you.
   2. **App.Formulas tab**: copy, select **App** in the Tree view, paste into the **Formulas** property.
   3. **Images tab** (only with Images = Media files): download the zip and upload every file under **Media > Upload**, keeping the names.
   4. **Screen YAML tab**: copy, then
      - **Container** output (default): select a screen and press **Ctrl+V**.
      - **Screen** output: in the Tree view, open a screen's **...** menu and choose **Paste**.

   For click-throughs between screens, name your Studio screens as the plugin does (frame name + `Screen`, for example `DashboardScreen`); the warnings list the names it expects.

## Quick start: command line

Needs Node 18 or later and a Figma personal access token (Figma > Settings > Security > Personal access tokens, with file read scope).

```bash
export FIGMA_TOKEN=figd_...
node dist/cli/figma2pa.mjs "https://www.figma.com/design/KEY/Name?node-id=12-34" --out ./powerapps
node dist/cli/figma2pa.mjs KEY --list                    # list frames
node dist/cli/figma2pa.mjs KEY --frames "Login,Home"     # chosen frames
node dist/cli/figma2pa.mjs KEY --output container        # pasteable containers
```

Each frame becomes `<Name>Screen.pa.yaml`, plus `conversion-report.md` listing anything that could not be matched exactly and `DataChecklist.md` listing what still needs a data formula. `--check` runs only the design check and writes `design-check.md`.

Options: `--page`, `--font-scale` (default 0.75), `--images inline|media`, `--no-autolayout`, `--no-components`, `--no-galleries`, `--include-hidden`, `--no-variables`, `--variables file.json`, `--input file.json` (offline, from a saved API response), `--app-name "My app"` (name of the `.msapp`, default the Figma file name), `--no-app` (skip the `.msapp`).

The output folder also gets `App.Formulas.txt` (paste into App > Formulas), `App.pa.yaml` (the same for source control) and, with `--images media`, a `media/` folder to upload.

Note: Figma's REST API only exposes variables on Enterprise plans. On other plans the CLI warns and writes bound values as literals; use the plugin (works on every plan) or `--variables` with an exported file to get App.Formulas.

## Several screens or a whole design at once

1. In Figma, select every screen frame you want. **Select all frames this size** (under *Several screens and App.Formulas*) selects every frame on the page that matches the size of the one you picked, which is handy when screens sit inside boards.
2. Choose **Screen** and **Convert**. **Download app** gives you all of them in one app file (see above). Or copy the Screen YAML and, in Studio's Tree view, open a screen's **...** menu and choose **Paste**: they all arrive at once. Studio accepts several screens in one paste (tested).
3. Screens get unique names. When two frames share a name (a Light and a Dark board both holding "Home"), the board's name goes in front: `LightHomeScreen`, `DarkHomeScreen`. Prototype links between the screens point at the right one.
4. **App.Formulas** is one set for all of them. It is merged, so it never has to be pieced together by hand:
   - Each run of the plugin on a file merges with the formulas from earlier runs of that file, so a screen that adds a new color adds one formula and changes nothing else. *Forget earlier conversions* starts over.
   - To merge with what is really in your app, copy App > Formulas in Studio (select all in the formula bar) and paste it into the box. Your own formulas are kept, formulas with the same name get the new value, new ones are added at the end under `// Added from Figma`.
   - Every generated formula ends with `// fig:<variable id>`. That marker keeps a variable's name the same across runs, even if you renamed it in the app, so screens pasted earlier keep working.
   - Paste the result over all of App.Formulas (select all, paste).

The command line does the same: it writes `AllScreens.pa.yaml` (one paste for all screens) and merges `App.Formulas.txt` with the one already in `--out`, or with `--formulas <file>` copied from your app.

## Phone, tablet and desktop

### App type

Choose the kind of app under **App type** (plugin and web page) or with command line flags. These are the settings Studio has under Settings > Display; the app file opens with them set, and the paste steps list them for an app you already have.

| Setting | Choices | Command line |
| --- | --- | --- |
| For | Phone, tablet and desktop (default), Phone only, Tablet only, Desktop and web only | `--device any\|phone\|tablet\|desktop` |
| Layout | Responsive, fills the screen (default); Fixed, scaled to fit | `--fit responsive\|fixed` |
| Screen size | Same as the design (default), a common device size, or custom | `--size design\|<preset>\|390x844` |
| Orientation | From the size, portrait, landscape | `--orientation auto\|portrait\|landscape` |
| Lock orientation | Automatic (on for phone and fixed apps), on, off | `--lock-orientation auto\|on\|off` |

Phone sizes: iPhone 12 to 14 (390 × 844), iPhone 15, 16 and Pixel (393 × 852), iPhone 16 Pro and 17 (402 × 874), iPhone Plus and Pro Max (430 × 932), iPhone SE and mini (375 × 667), Android compact (360 × 800), Galaxy and Pixel XL (412 × 915). Tablet and desktop sizes include iPad, iPad mini, iPad Pro, Android tablets, the Power Apps 16:9 and 3:2 sizes, and 1366, 1440, 1536, 1920 and 1280 wide windows. `figma2pa --help` lists the preset names.

- **Phone only, responsive**: only the phone layouts of a screen are used, the app is set to the phone size in portrait with orientation locked, and screens fill any phone. App.MinScreenWidth and MinScreenHeight are 320 and 568, so a narrower window scrolls rather than squeezing the layout. Tablet only and desktop only work the same way with their own minimums (600 × 600 and 1024 × 600).
- **Fixed, scaled to fit**: the design keeps its size and Power Apps scales the whole app to the device (Scale to fit and Lock aspect ratio on). A frame drawn at another width is scaled to the chosen size, so a 375 px design fills a 390 px app exactly. A frame taller than the app is called out, because Studio cuts off what is below.
- Every app uses Studio's Tablet format with a custom size. Studio's Phone format draws on a fixed 640 × 1136 canvas at twice Figma's scale and offers no other sizes, so designs would be resized; the Tablet format keeps Figma's pixels and is what Microsoft recommends for responsive apps, phones included.

### App details

Under **App details** (plugin), **Settings > App details** (web page) or with command line flags:

| Setting | What it does | Command line |
| --- | --- | --- |
| Description | Shown under the app's name on the Apps list | `--description "Track orders"` |
| Tile colour | Colour of the app's tile on the Apps list and in Teams | `--app-color #1F6FEB` |
| Language | Language and region of the app (default en-US) | `--locale en-GB` |
| Report errors | `App.OnError` records every unhandled error with `Trace` (so it shows in Monitor and Application Insights) and shows a plain message instead of Studio's default banner | `--report-errors` |
| Ask before leaving | `App.ConfirmExit` asks people before they close the app | `--confirm-exit` |

The app file has these set. When pasting into an app you already have, `App.pa.yaml` holds the OnError and ConfirmExit formulas and the steps say where they go.

How to try it: in the web page, open **Settings**, fill in **App details**, convert with **Whole app**, and import the `.msapp`. In Studio, Settings > General shows the description, and `App.OnError` holds the error handler.

### How controls resize

In a responsive app, the **Resizing** setting decides how controls follow the screen:

- **Smart (default)**: Figma constraints become formulas (`Left & right` becomes `Width = Parent.Width - 32`, `Right` becomes `X = Parent.Width - 72`, `Center` stays centered, `Scale` keeps proportions). Layers left at Figma's default left/top constraint get sensible guesses: full-width or wide bars and cards stretch, centered items stay centered, small items near the right or bottom edge stay there. Auto layout children that fill their parent stretch, rows of equal cards share the width, and a long auto layout screen scrolls.
- **Figma constraints only**: only what is set in Figma.

A fixed app uses exact positions and sizes. `--responsive smart|constraints|off` still works on the command line; `off` is the same as `--fit fixed`.

Single-line text cuts off with "…" rather than wrapping when a layout narrows.

**Different layouts per device.** Select the Mobile, Tablet and Desktop frames of a screen together ("Orders – Mobile" and "Orders – Desktop", or frames named the same on boards called Mobile and Desktop). With **Merge phone/tablet/desktop** on and App type For: Phone, tablet and desktop, they become one screen that holds each layout in its own container and shows the right one for the width. It switches halfway between the design widths (390 and 1366 switch at 878). Links to any of those frames go to the one screen. The command line does the same, unless you pass `--no-breakpoints`; `--responsive smart|constraints|off` sets the sizing.

![The same pasted screen at three widths](docs/images/responsive-sizes.png)

## Data-ready designs: {Source.Field} layer names

Name layers after your data and the app comes out ready to connect:

- A list frame named `{Orders}` (with auto layout) becomes a gallery, even if you drew only one row.
- Layers inside a row named `{Orders.Title}`, `{Orders.Due Date}` or `{Orders.Photo}` become gallery columns with exactly those names, and the row controls read `ThisItem.Title`, `ThisItem.'Due Date'`, `ThisItem.Photo`.
- Until you connect a source, Items holds the sample rows from Figma, marked `/* … replace this with Orders */`. Add the Orders data source in Studio and set the gallery's Items to `Orders`: nothing else needs editing.
- A `{Orders.Title}` layer outside a list keeps its sample text with a `/* Data: Orders.Title */` note.
- DataChecklist.md names the exact source and field for these controls.

### Connect a {Source} to a SharePoint list

Tell the converter which SharePoint list each `{Source}` is, and the gallery reads the list itself instead of sample rows.

- **Web page:** Settings > **SharePoint lists** > **Add a list**. Fill in the Figma name (`Orders`), the list's name in SharePoint (`Order Requests`), its site, and any column types: `Status: Choice, Owner: Person (Requested By), Amount: Currency`. The name in brackets is the SharePoint column, when it differs from the Figma field.
- **Figma plugin:** under **SharePoint lists**, one list per line: `Orders = Order Requests | Status: Choice, Owner: Person (Requested By)`.
- **Command line:** `--sharepoint lists.json`:

```json
[
  {
    "source": "Orders",
    "list": "Order Requests",
    "site": "https://contoso.sharepoint.com/sites/Sales",
    "fields": {
      "Status": "choice",
      "Owner": { "type": "person", "column": "Requested By" },
      "Amount": "currency"
    },
    "sort": "Modified desc"
  }
]
```

Column types: text, note, number, currency, date, datetime, boolean, choice, person, lookup, hyperlink. A field you leave out is single line text with the same name.

What you get:

- The gallery's Items is the list (`'Order Requests'`), and each row shows its column the way the type needs: a choice or lookup shows `.Value`, a person `.DisplayName`, a date `Text(…, DateTimeFormat.ShortDate)`, currency `Text(…, "#,##0.00")`, Yes/No as "Yes" or "No".
- If the screen has one search box (a text input named like Search, Find or Filter, or with "search" in its hint), the gallery filters as people type: `Filter('Order Requests', StartsWith(Title, txtSearch.Text))`. `StartsWith` keeps it delegable, so it works on lists over 500 items.
- A dropdown named `{Orders.Status}` on the same screen lists the column's choices and filters the gallery. It starts empty, and empty shows every row: `IsBlank(drpStatus.Selected.Value) || Status.Value = drpStatus.Selected.Value`. Both parts run on SharePoint, so no 500-item limit.
- **Sort:** give the link a sort column (`"sort": "Modified desc"` in the JSON, **Sort by** in the web page, `| sort: Modified desc` in the plugin). A button or icon named like `Sort` on the screen flips the order. Choice, person and lookup columns can't be sorted on SharePoint's side, so those are left unsorted with a note.
- The gallery shows Power Apps' loading dots while the list loads (`LoadingSpinner.Data`).
- A "No Order Requests to show" message appears when the gallery is empty.
- A `{Orders.Title}` layer outside a list shows the first item's column.

**One step in Studio.** The app file does not carry the connection: Studio marks a list that arrives inside an imported file as "Not connected" (tested December 2026). So after importing, add each list once: **Data > Add data > SharePoint**, choose the site, tick the list, **Connect**. The screens show live data at once; nothing else needs editing. The steps and DataChecklist.md list the exact lists and sites.

How to try it: in the web page, name a list frame `{Orders}` with `{Orders.Title}` layers in its row and a text input named Search, link Orders to one of your SharePoint lists under Settings, convert with **Whole app**, import the `.msapp`, and add the list as above. Type in the search box in Preview to see the filter and the empty message. Add a dropdown layer named `{Orders.Status}` and a `Sort` button to try the filter and sort.

### Connect a {Source} to a Dataverse table

The same link works for a Dataverse table. Set the source to Dataverse and give the table's display name; no site is needed.

- **Web page:** Settings > **SharePoint lists and Dataverse tables** > **Add a list or table**, then pick **Dataverse table** under **Source**.
- **Figma plugin:** `Accounts = Dataverse Accounts | Category: Choice, Contact: Lookup (Primary Contact.Full Name)`.
- **Command line:** in the `--sharepoint` JSON, `{ "source": "Accounts", "kind": "dataverse", "table": "Accounts", "fields": { "Contact": { "type": "lookup", "column": "Primary Contact.Full Name" } } }`.

What changes for Dataverse:

- A choice column shows `Text(ThisItem.Category)`, and its dropdown filters with `Category = drpCategory.Selected.Value`. Choice columns can be sorted on Dataverse.
- A lookup or person column shows a column of the related row. Write it as `Lookup (Primary Contact.Full Name)`: the part before the dot is the lookup column, the part after it is the column to show. With no dot it shows `.Name` for a lookup and `'Full Name'` for a person.
- Dropdowns over a choice use `Choices(Accounts.Category)`.
- After importing, add the table once: **Data > Add data**, search for it, and select it under Tables. Studio does not accept a table inside the imported file (it rejects a `DataSources` block in `App.pa.yaml` with error PA1022, tested December 2026).

How to try it: link `Accounts` to the Dataverse Accounts table, convert, import, and add Accounts from **Add data**. The search box, the category dropdown and the Sort button work with no formula errors or delegation warnings.

### Forms that save

A screen with linked fields and a Save button becomes a form that writes back to the list or table. The fields keep the look you drew; the converter wires them up.

- Name each field after its column: a text input `Title input {Orders.Title}`, a dropdown `{Orders.Status}`, a date picker `{Orders.Due}`, a toggle `{Orders.Paid}`.
- Add a button named like **Save** or **Submit**. Buttons named like **Delete** and **Cancel** are wired too.
- The fields show the item in a screen variable, `locOrdersItem` (named after the source), and are empty for a new item. Save runs `Patch(List, If(IsBlank(locOrdersItem), Defaults(List), locOrdersItem), {Title: txtTitle.Text, ...})` inside `IfError`, keeps the saved item, and shows "Saved" or the error with `Notify`. A prototype link on the Save button (back to the list, say) runs only after a successful save.
- Delete removes the item and is disabled for a new one. Cancel resets the fields and goes back.
- On the list screen, a linked gallery's row click and a **New** button that navigate to another screen pass the item along: `Navigate(EditOrderScreen, ScreenTransition.None, {locOrdersItem: ThisItem})`, and `Blank()` for New.
- Each column type saves the way it needs: `Value(...)` for numbers and currency, `.SelectedDate` for dates, `.Value` for Yes/No toggles, `.Selected` for SharePoint choices, lookups and people, and `.Selected.Value` for Dataverse choices. A field that can't hold its column (a text box for a person) is left out with a note.

How to try it: draw a list screen with an `{Orders}` list and a **New** button, and an edit screen with `{Orders.Title}` and `{Orders.Status}` fields and **Save**, **Delete** and **Cancel** buttons. Link both with prototype clicks, link Orders under Settings, convert with **Whole app**, import, and add the list. In Preview, pick a row, change it and save.

### Edit and Display form controls

To get Studio's own form controls instead, put the fields in a frame named like a form, with the source in braces:

- `Order form {Orders}`, `Edit form {Orders}` or `frmOrder {Orders}` becomes an **Edit form** (`Form@2.4.4`).
- `Order details {Orders}`, `Display form {Orders}` or `View form {Orders}` becomes a **Display form** (`FormViewer@2.3.4`).

Each `{Orders.Field}` layer inside the frame becomes a data card for that column, placed where you drew it: fields side by side become columns (up to 4), and the card's label, required star and error message come from the list or table. Each column type gets the card Studio itself makes: a text box (multi-line for `note`), a number box for numbers and currency, a date picker, a combo box for choices, lookups and Dataverse Yes/No. A Display form shows each value as text.

On a screen with an Edit form, **Save** runs `SubmitForm`, the form shows "Saved" or the error, and the button's prototype link runs after a successful save. **Delete** removes the item and **Cancel** runs `ResetForm` and goes back. The form edits the item passed in from the list (`locOrdersItem`) and starts as a new item when there is none.

**Internal column names.** A card must name its column by its internal name (SharePoint) or logical name (Dataverse). With a display name, Studio shows no error, but the save silently skips that field (tested December 2026: a Dataverse save then failed with "Field 'name' is required"). Give the name in brackets: `Due: Date (Due Date) [DueDate]` in the web page or plugin, or `"name": "DueDate"` in the JSON. When it is left out, the converter guesses (SharePoint: `Title` stays, spaces become `_x0020_`; Dataverse: lowercase with no spaces) and the data checklist asks you to check it.

SharePoint person and lookup columns, and SharePoint Yes/No, don't get a card yet; the report lists them, and you can add them in Studio's Fields pane.

How to try it: name a frame `Account form {Accounts}` with `{Accounts.Name}`, `{Accounts.Employees}` and `{Accounts.Category}` layers, add **Save**, **Delete** and **Cancel** buttons, link Accounts to the Dataverse Accounts table with `Name: Text (Account Name) [name], Employees: Number (Number of Employees) [numberofemployees], Category: Choice [accountcategorycode]`, convert, import and add Accounts. In Preview, type a name and save. Tested December 2026 against Dataverse Accounts: the form pasted with no formula errors, and create, update (no duplicate row) and delete all worked.

Not yet: image and attachment columns are a later phase. For lists in other environments, see the next section.

## Dev, test and prod: solutions

`--solution` (command line) or **Download solution** (web page, under the app download) puts the app in a Power Platform solution `.zip`, with an environment variable for each SharePoint site and list, a connection reference for SharePoint, a starter flow for each `[flow: ...]` the screens run, and a `deploymentSettings.json` for `pac solution import --settings-file`. Import it with **Solutions > Import solution**: the wizard asks for the connection and shows each variable as a site or list picker. Set your own publisher with `--publisher Contoso --prefix con`. Details, naming and a pipeline example: [docs/SOLUTIONS.md](docs/SOLUTIONS.md).

## App logic from layer names

Tags in square brackets after a layer's name add behaviour. They come off the name before conversion, so control names stay clean. Several tags can sit on one layer.

| Tag | What the app does |
| --- | --- |
| `Save [notify: Saved]` | After the click, shows "Saved" as a green notification. Also `[notify error: …]`, `[notify warning: …]`, `[notify info: …]`. |
| `Delete [confirm: Delete this order?]` | The click first opens a dialog with the question, Cancel, and a button with the layer's own label ("Delete") in its colour. That button runs the click: its prototype link, `[notify]` and `[flow]`. |
| `Approve all [role: Finance Admins]` | The layer shows only to members of that Microsoft 365 group. Give the group's name, email or id; several with commas. Each group becomes a named formula (`IsFinanceAdmins`) in App.Formulas, read once from `Office365Groups.ListOwnedGroupsV3()` (groups the user belongs to or owns). Add the **Office 365 Groups** connector once in Studio; until then those layers stay hidden. |
| `Title [required]` | The screen's submit buttons stay disabled until the field is filled in. Works on text inputs, dropdowns, combo boxes, check boxes, toggles, date pickers and radios. |
| `Email [email]`, `[number]`, `[phone]` | The text must look like an email, a number or a phone number; the border turns red while it does not. With `[required]` it must also be filled in. |
| `Send [flow: Send approval (Title, Amount)]` | The click runs the Power Automate flow: `'Send approval'.Run(Title.Text, Value(Amount.Text))`, before any `[notify]`. The names in brackets are input layers on the screen; text inputs pass text (a number with `[number]`), check boxes and toggles yes/no, dropdowns and radios their choice, date pickers the date as `yyyy-mm-dd`. The checklist says to add the flow (Power Automate pane > Add flow) or create it with the Power Apps (V2) trigger and those inputs. With `--solution` or **Download solution**, the solution also holds a starter flow with that trigger and a Respond to a Power App step, turned on after import. |
| `Go [submit]` | Marks which buttons wait for the checked fields. Without it, buttons whose label starts with Save, Submit, Send, Continue, Next, Sign in, Register, Create and similar words wait. |

Tested in Studio (December 2026) with classic and modern controls: the disabled Send button, the red email border, the notifications and the confirm dialog all work in Preview, and the app checker shows no errors besides the role checks waiting for the Office 365 Groups connector.

## Light and dark theme at run time

When a Figma variable collection has Light and Dark modes, its mode formula reads a global variable: `ColorsMode = Coalesce(gblThemeMode, "Light")`, so `Set(gblThemeMode, "Dark")` anywhere switches every color bound to those variables while the app runs. The app file sets `gblThemeMode` in App.OnStart for you; when pasting instead, set App.OnStart to `Set(gblThemeMode, "Light")` once. A toggle layer named like "Dark mode toggle" or "Theme switch" is wired up to flip it. Turn this off with `--no-theme-switch` to keep a fixed mode.

## Accessibility

Every conversion passes Studio's Accessibility checker rules it can know about:

- Screen reader labels (`AccessibleLabel`) from the component's description, the layer name or its text. Pictures with default names and pictures in gallery rows are marked decorative (`""`).
- Transparent click layers over cards and icons carry their words as invisible text, since classic buttons have no AccessibleLabel.
- Interactive controls get `TabIndex` 0 and a visible 2 px focus ring. Power Apps retired custom tab orders (values above 0 count as 0): keyboard and screen reader order follow position, top to bottom then left to right, grouped by container, and the converter keeps Figma's frames as containers, so the order follows the design.
- Text whose contrast with the solid color behind it is under WCAG AA (4.5:1, or 3:1 for large text) is listed as a warning.

Turn it off with `--no-accessibility` (option `accessibility: false`).

## How it maps

| Figma | Power Apps |
| --- | --- |
| Frame with auto layout | `GroupContainer` AutoLayout: direction, gap, padding, justify (incl. space between), align, wrap; children keep fixed or fill sizing (`FillPortions`, `AlignInContainer.Stretch`) |
| Frame / group without auto layout | `GroupContainer` ManualLayout with exact X/Y |
| Text | `Label` (font, weight, size px→pt, colour, alignment, line height, italic/underline/strike, upper/lower case) |
| Text with mixed styles | `HtmlViewer` with styled spans |
| Rectangle | `Rectangle`, or a rounded empty container when it has corner radii or a shadow |
| Circle | Container with full radius |
| Line | Thin `Rectangle` |
| Image fill | `Image` with the picture embedded as a data URI, fill/fit/tile/stretch kept |
| Vector, icon, logo, boolean shape, gradient shape, rotated or blurred layers | Exported from Figma as SVG and shown in an `Image` (pixel exact) |
| Frame holding one plain text (nav item, heading, kit label) | One `Label`: the frame's size, fill and border, with the text placed by padding (rounded or shadowed frames stay a container, since a classic Label has no corners or shadow) |
| Layer named/instance of Button, single text | `Classic/Button` with hover and pressed states |
| Unnamed rounded box with a short centered text, or with an icon and text | `Classic/Button` (icon + text: the design drawn exactly, with a transparent button on top) |
| Small pill without a click (badge, tag, status), or a box named badge/tag/title/bar/card | Stays a label or container, not a button |
| Anything with a prototype "On click" | A button: a box with one text becomes a `Classic/Button`, a text link a transparent button drawn like the text |
| Same component side by side (Today / Yesterday / Other) | One kind of control: if the selected option is a button, so are the others |
| Input / Text field / Search / Password, or an unnamed outlined box with left-aligned text | `Classic/TextInput` with hint text from the placeholder or example value; icons drawn over the field; password mode. A field with its caption above ("Email" over the box) becomes a label plus the input |
| Toggle / Switch, Checkbox, Dropdown / Select, Date picker | `Classic/Toggle`, `Classic/CheckBox`, `Classic/DropDown`, `Classic/DatePicker` |
| 3+ identical siblings in an auto layout list | `Gallery` with an `Items` table holding the texts, icons and fills that differ per row |
| Timer / Countdown with a time text (05:00) | `Timer` counting down from that time (`Duration` in ms, text shown as mm:ss) |
| Progress bar (wide thin track with a filled part) | A track container with a bar sized by `Parent.Width * share`; `ModernProgressBar` in modern mode |
| Spinner / Loader | The design as a picture; `ModernSpinner` in modern mode |
| List box (several rows of text, one highlighted) | `ListBox` with the rows as `Items` and the highlighted row selected |
| Rich text editor / Text editor / WYSIWYG | `RichTextEditor` starting with the design text |
| Number / Quantity field / Stepper | `Classic/TextInput` in number format; `ModernNumberInput` in modern mode |
| Text with an "Open URL" click | Transparent text button running `Launch(url)`; `ModernLink` in modern mode |
| Icon from a kit (Icon / Search, ic_search_24px, icons/arrow-left), only with "Use Power Apps icons" | `Classic/Icon` with the matching built-in icon and its colour; otherwise exported as SVG |
| Camera / Webcam, Signature pad / Drawing pad, PDF viewer, Map, Video player, Audio player (a box with at most a caption) | `Camera`, `PenInput`, `PDFViewer`, `Map`, `Video`, `Audio` filling the box, with its fill and border |
| Scan barcode / QR scanner button | `BarcodeReader` with the button's words, font and corner radius |
| Record voice / Microphone button | `Microphone` in the button's colours |
| Add photo / Upload picture | Studio's Add picture: an `Image` showing the picked picture under a see-through `AddMedia` with the design's words, inside the design's box |
| Attachments / File upload / Drop zone | The drawing in classic (the classic attachments control only works inside forms); `ModernAttachments` in modern mode |
| Address search / Address input | `AddressInput` with the placeholder as hint text |
| Column chart: three or more bars of similar width on one baseline, with a category label under each | A title `Label` and `BarChart` in the chart's card. Values come from the numbers over the bars, else from the y-axis ticks, else from the bar heights; bar colours go to `ItemColorSet` |
| Pie or donut chart: same-size ellipse slices with a legend of swatch, name and number | `PieChart` with the legend's names and numbers; the drawn legend stays as labels |
| Table: a header row over three or more rows of text cells lined up under its titles (modern mode) | `ModernDataGrid` with one text column per title, sized like the drawing, filled with the drawn rows. Classic mode keeps the gallery, since Studio no longer offers a classic data table |
| Drop shadow | `DropShadow.Light/Regular/Bold` (closest preset) |

Detection weighs layer names, component and variant names, the layer's shape and contents, and prototype clicks. Naming layers clearly in Figma (for example "Button/Primary", "Email input", "Nav item") gives the best results.

**Force a control with a tag.** Put the control in square brackets anywhere in the layer name and the converter uses it, whatever the layer looks like: `Sign in [button]`, `Status [label]`, `Email [input]`, `Country [dropdown]`, `Agree [checkbox]`, `Dark mode [toggle]`, `Meal [radio]`, `Volume [slider]`, `Score [rating]`, `Due [datepicker]`, `Search [icon]` (built-in icon when the name matches one), `Session [timer]`, `Upload [progress]`, `Busy [spinner]`, `Fruit [listbox]`, `Notes [richtext]`, `Qty [number]`, `Preview [camera]`, `Scan [barcode]`, `Sign [signature]`, `Photo [addpicture]`, `Files [attachments]`, `Clip [audio]`, `Intro [video]`, `Record [mic]`, `Contract [pdf]`, `Stores [map]`, `Where [address]`, `Sales [chart]`, `Share [piechart]` (these work on a plain rectangle too), `Logo [image]` (exported as a picture), `Card [container]` (no guessing inside it). The tag is left out of control names and screen reader labels.

## Known limits

- Power Apps has no letter spacing, inner shadows, blend modes or per-side borders; these are dropped and listed as warnings.
- Fonts outside Power Apps' built-in list (for example Inter, Roboto) are set by name and only show where the font is installed. Choose a built-in font such as Segoe UI or Open Sans in Figma for exact results everywhere.
- Containers always clip their content in Power Apps.
- Gradient fills on containers use their first colour; gradient shapes are exported as SVG and stay exact.
- Embedded images make large formulas. The plugin re-exports photos over 150 KB as JPEG at up to 2x their size on the canvas, but a full-bleed photo can still add a few hundred KB. For several big photos, switch Images to Media files.
- Text that hugs its width inside a space-between row is set to fill the free space, so a fallback font in Power Apps doesn't cut it off.
- Letter spacing isn't supported in Power Apps and is dropped. Fonts that Power Apps doesn't have (Inter, Montserrat and so on) fall back to the browser's font.
- In a fixed app, a screen taller than the app's size is cut off at the bottom. Choose a taller size or a responsive layout.
- Named formulas are fixed values: to switch Light/Dark at runtime, change `ThemeMode = "Light";` to read a variable, for example `ThemeMode = Coalesce(gblThemeMode, "Light");`.
- Prototype overlays, swaps and scroll-to actions are not converted (they are listed as warnings).
- Map and address input need the geospatial features turned on for the environment in the Power Platform admin center; until then Studio shows a notice in their place. Barcode reader, address input, map and PDF viewer have no accessible label property in Studio.
- Tables in modern mode show plain text: status pills, per-row colours and header styling are not kept (the Data Grid has no per-column styling). Rows with pictures, icons or controls stay a gallery.
- Charts hold the numbers read from the drawing as a fixed `Table(...)`. Point `Items` at your data. Line charts and charts that can't be read stay as pictures.
- Galleries are filled with static rows from the design. Point `Items` at your data source and the `ThisItem.*` fields at its columns.

## Development

Every pull request runs `.github/workflows/ci.yml`: type check, `npm test`, a check that `dist/` was rebuilt, `npm run fidelity` and `npm run web-check` (which fails on any Content Security Policy violation).

The web page lives in `src/web/`. `npm run site` builds it into `site/` (serve that folder to try it); `.github/workflows/pages.yml` builds and deploys it to GitHub Pages on every push to `main`.

```bash
npm install
npm run build      # type check, bundle plugin + CLI
npm test           # converts a sample design, validates it against Microsoft's pa.yaml v3 schema, runs the plugin against a mock Figma API
PLAYWRIGHT_PATH=... node test/ui-check.mjs ui.png   # renders the plugin window and checks the images zip
node test/preview.mjs test/out/screen.pa.yaml preview.png   # rough HTML render of generated YAML
```

Layout: `src/core` (IR, classification, conversion, YAML), `src/plugin` (Figma plugin), `src/cli` (command line), `test`.

## Fidelity tests

`npm run fidelity` checks that converted screens look like the Figma design. For every design in the corpus it converts each frame, draws the result with Power Apps' layout rules (a browser preview of how Studio places controls), and compares it with Figma two ways: each control's box against its Figma layer (within 2 px), and the pixels inside each Figma layer. The report lands in `test/fidelity/out/index.html`: Figma, Power Apps and the difference side by side, plus the layers that sit or look different. It also writes one `.msapp` per design so the same screens can be opened in Studio.

- **Corpus:** `test/corpus/*.json` (public designs, committed; `test/corpus/synthetic.mjs` builds the two synthetic ones) and `test/fixture.json`. `test/corpus/baseline.json` holds each frame's current numbers, and `--check` fails if one gets worse. Pixel numbers depend on the fonts and anti-aliasing of the machine, so GitHub's runners check against their own `test/corpus/baseline.ci.json` (`FIDELITY_BASELINE=baseline.ci.json`). After a fix that improves things, run `node test/fidelity.mjs --update-baseline`.
- **Right control per layer:** `node test/controls.mjs` (part of `npm test`) converts the corpus and checks a hand-checked list of layers in `test/corpus/<design>.controls.json`: each Figma layer id with the control it should become (`Button`, `Label`, `TextInput`, `Container`...). `--write` adds the boxes, fields and toggles not listed yet with the control they become today, for a person to review. Private snapshots keep their list beside them as `<snapshot>.controls.json`.
- **Your own designs:** in the plugin, select frames and use **Fidelity testing > Save test snapshot**. That saves the layers, pictures and Figma's own PNG of each frame. Keep private designs out of this public repo: put the files in any folder and run `node test/fidelity.mjs path/to/folder` (or set `FIDELITY_CORPUS`). A Figma REST file response (`GET /v1/files/:key`) works as input too.
- **Studio ground truth:** the preview is an approximation. Open the design's `.msapp` from the report folder in Studio, screenshot each screen at 100% zoom, and save them as `<snapshot>.studio/<frame name>.png` next to the snapshot; the next run diffs those against Figma as well.
