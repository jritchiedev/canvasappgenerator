# How Studio stores data sources, connections and solution parts

Notes taken from a real app exported from Power Apps in September 2026 (Studio document version 1.349, `MSAppStructureVersion` 2.4.0): a canvas app inside a solution, reading four SharePoint lists, Office 365 Users, Office 365 Groups and a Power Automate flow, with environment variables for the site and lists. Names, addresses and ids below are placeholders. Microsoft does not document these JSON files and says they can change between Studio versions, so the converter only writes what has been seen here and checked by importing into Studio.

## Inside the .msapp

### References/DataSources.json

`{"DataSources": [ ... ]}`, one entry per data source in the Data panel.

SharePoint list (`Type: ConnectedDataSourceInfo`):

| Key | Example | Notes |
| --- | --- | --- |
| `Name` | `Orders` | The name formulas use |
| `Type` | `ConnectedDataSourceInfo` | |
| `ApiId` | `/providers/microsoft.powerapps/apis/shared_sharepointonline` | |
| `DatasetName` | `https://contoso.sharepoint.com/sites/Example` | The site address |
| `TableName` | list GUID | Not the list's title |
| `EncodeDataset` | `true` | |
| `IsSampleData`, `IsWritable` | `false`, `true` | |
| `CdpRevision` | `{"RevisionNumber":1,"BaseUrl":"/","LastChangedTimeString":"…Z"}` | |
| `DataEntityMetadataJson` | `{"<list GUID>": "<JSON text>"}` | The SharePoint connector's table description, as a string: `name`, `title`, `x-ms-permission`, `x-ms-capabilities` (sort and filter limits, paging), `schema.items.properties` (one per column, with `type`, `format`, `x-ms-permission`, `x-ms-sort`, `x-ms-capabilities.filterFunctions`), `x-ms-relationships`, `x-ms-displayFormat`, `referencedEntities`, `webUrl`. 15 to 45 KB per list |
| `ConnectedDataSourceInfoNameMapping` | `{"Due_x0020_Date": "Due Date", ...}` | Internal column name to display name |

Column shapes in `schema.items.properties`:

| SharePoint column | Shape |
| --- | --- |
| Single line of text | `type: string`, `maxLength: 255`, filter `eq`, `startswith` |
| Multiple lines | `type: string`, sort `none` |
| Number | `type: number`, `format: double` |
| Date only | `type: string`, `format: date` |
| Date and time | `type: string`, `format: date-time` |
| Yes/No | `type: boolean` |
| Choice | `type: object` with `Value` and `Id`, `x-ms-capabilities.x-ms-sp.IsChoice: true`, `Value` has `x-ms-dynamic-values` (operation `GetEntityValues`), plus a hidden `<Column>#Id` integer |
| Person | `type: object` with `Claims`, `DisplayName`, `Email`, `Picture`, `Department`, `JobTitle`, plus a hidden `<Column>#Claims` string and a `referencedEntities` entry |
| Attachments | `{Attachments}`, `format: x-ms-containedMediaEntity` |

System columns present on every list: `ID`, `Title`, `Modified`, `Created`, `Author`, `Editor`, and the braced ones (`{Identifier}`, `{IsFolder}`, `{Thumbnail}`, `{Link}`, `{Name}`, `{FilenameWithExtension}`, `{Path}`, `{FullPath}`, `{ModerationStatus}`, `{ModerationComment}`, `{ContentType}`, `{HasAttachments}`, `{Attachments}`, `{VersionNumber}`, `{TriggerWindowStartToken}`, `{TriggerWindowEndToken}`).

Action connectors (Office 365 Users, Groups, a flow): `Type: ServiceInfo`, `ServiceKind: ConnectedWadl`, `ApiId` (`.../shared_office365users`, `.../shared_office365groups`, `.../shared_logicflows`) and a large `WadlMetadata` object. A flow also has `FlowNameId` and `WorkflowEntityId`.

Sample tables Studio adds for galleries and combo boxes: `Type: StaticDataSourceInfo` with `Schema` (`*[Value1:s, Value2:n]`), `Data` and `IsSampleData: true`.

### Properties.json: LocalConnectionReferences

A JSON string. One entry per connection, keyed by a GUID:

```json
{
  "<guid>": {
    "id": "<guid>",
    "connectionInstanceId": "/providers/microsoft.powerapps/apis/shared_sharepointonline/connections/<connection id>",
    "dataSources": ["Orders", "Customers"],
    "datasets": {
      "<site url>_<site env var name>": {
        "datasetOverride": { "name": "<site url>", "environmentVariableName": "<prefix>_Site" },
        "dataSources": {
          "Orders": { "tableName": "<list guid>", "tableNameOverride": { "name": "<list guid>", "environmentVariableName": "<prefix>_OrdersList" } }
        }
      }
    },
    "dependencies": {},
    "dependents": [],
    "connectionRef": { "id": "/providers/microsoft.powerapps/apis/shared_sharepointonline", "displayName": "SharePoint", "apiTier": "Standard", "iconUri": "…", "parameterHints": {}, "parameterHintsV2": {} },
    "appActions": []
  }
}
```

Without environment variables the dataset key is just the site address and the overrides are absent (to be confirmed with an export of an app outside a solution).

Other keys seen: `AppDescription`, `DocumentType: "App"`, `AppCreationSource: "AppFromScratch"`, `DefaultConnectedDataSourceMaxGetRowsCount: 500` (Settings > data row limit), `EnableInstrumentation`, `ConnectionString` (Application Insights).

### What happens when a generated app carries a SharePoint list

Tested December 2026 by importing generated `.msapp` files: an app with a SharePoint entry in `DataSources.json` and `LocalConnectionReferences` opens, but the list shows "Not connected" with a banner asking to delete and re-add it, even with the maker's real connection id. Refresh does not fix it. Leaving out `DataEntityMetadataJson` makes the import fail (the app opens empty). Removing the list and adding it again in Studio under the same name makes every formula that names it work. So the converter writes formulas that name the list and leaves the data source out; Studio's own saved copy of a connected app has not been compared yet.

### Src/App.pa.yaml

No `DataSources` section was written by Studio for this app, even though the public pa.yaml v3 schema has one. Data sources live only in the JSON above.

### Forms

Studio wrote `Form@2.4.4` with `TypedDataCard@1.0.7` cards. Card variants seen: `ClassicTextualEdit`, `ClassicTextualView`, `ClassicNumberEdit`, `ClassicDateEdit`, `ClassicComboBoxEdit`, `ClassicAttachmentsEdit`. Each card has `DataField` (internal column name in quotes) and `Update` (for example `=Value(DataCardValue18.Text)` or `=DataCardValue2.Selected`). Also `Attachments@2.3.0` and `Classic/DatePicker@2.6.0` (the converter now writes 2.6.0 too).

Read again in December 2026 by inserting an Edit form and a Display form over Dataverse Accounts in a blank app and copying the screen: Studio now inserts `Form@2.4.4` (`Variant: Classic`, `Layout: Vertical`), `FormViewer@2.3.4` (`Layout: Vertical`, no Variant) and `TypedDataCard@1.0.8` with `IsLocked: true`. A card's children carry `MetadataKey`: `FieldName` (label), `FieldValue` (input), `ErrorMessage` and `FieldRequired` (the star). Card variants by column type:

| Column | Card variant | Value control | Update |
|---|---|---|---|
| Text | `ClassicTextualEdit` | TextInput, `MaxLength: =Parent.MaxLength`, `DelayOutput: =true` | `.Text` |
| Multi-line | `ClassicTextualMultilineEdit` | TextInput, `Mode: =TextMode.MultiLine` | `.Text` |
| Number, currency | `ClassicNumberEdit`, `ClassicCurrencyEdit` | TextInput, `Format: =TextFormat.Number` | `Value(.Text)` |
| Date | `ClassicDateEdit` | DatePicker, `DefaultDate: =Parent.Default` | `.SelectedDate` |
| Dataverse choice, Yes/No | `ClassicComboBoxOptionSetSingleEdit` | ComboBox, `Items: =Choices('Category (Accounts)')`, `DefaultSelectedItems: =[Parent.Default]` | `.Selected.Value` |
| Dataverse lookup | `ClassicComboBoxEdit` | ComboBox, `Items: =Choices([@Accounts].primarycontactid)`, `DefaultSelectedItems: =Parent.Default` | `.Selected` |
| SharePoint choice | `ClassicComboBoxEdit` | ComboBox, `Items: =Choices([@List].'Column')`, `DisplayFields`/`SearchFields: =["Value"]` | `.Selected` |
| Any, Display form | `ClassicTextualView` | Label, `Text: =Parent.Default` | |

`DataField` must be the internal (SharePoint) or logical (Dataverse) name. A display name there is accepted with no error in Studio, but `SubmitForm` leaves the field out of the save. Card `DisplayName` and `Required` read `DataSourceInfo([@Source], DataSourceInfo.DisplayName, "name")`.

## Control versions Studio inserts

Read in December 2026 from a blank app: each control inserted from the Insert pane, then Tree view > Screen > Copy and the clipboard YAML read back. The converter only writes versions from this list.

- Classic: `Label@2.5.1`, `Classic/Button@2.2.0`, `Classic/TextInput@2.3.2`, `Classic/DropDown@2.3.1`, `Classic/ComboBox@2.4.0`, `Classic/DatePicker@2.6.0`, `Classic/CheckBox@2.1.0`, `Classic/Radio@2.3.0`, `Classic/Toggle@2.1.0`, `Classic/Slider@2.1.0`, `Rating@2.1.0`, `Classic/Icon@2.5.0`, `ListBox@2.2.0`, `RichTextEditor@2.7.1`, `PenInput@2.3.0`, `Timer@2.1.1`, `HtmlViewer@2.1.0`, `Camera@2.4.0`, `BarcodeReader@1.0.25`, `AddMedia@2.2.1` with `Image@2.2.3` (Group `AddMediaWithImage`), `Video@2.4.2`, `Audio@2.3.1`, `Microphone@2.2.0`, `Import@2.1.0`, `Export@2.1.0`, `PDFViewer@2.5.0`, `Map@1.8.27`, `AddressInput@1.3.21`, `Toolbar@2.0.5`, `Header@0.0.44`.
- Charts: a title `Label` plus `BarChart@2.4.0` (column chart), `LineChart@2.3.0` or `PieChart@2.3.0`, and `Legend@2.1.0`, tied together by a `Group:` key. `Items.Labels` and `Items.Series1`.. map columns; the legend reads `Chart.SeriesLabels` and `Chart.ItemColorSet`. Shapes: `Circle@2.3.0`, `Triangle@2.3.0`, `Arrow@2.3.0`, `Star@2.4.0`.
- Modern: `ModernButton@1.0.0`, `ModernTextInput@1.1.4`, `ModernDropdown@1.0.4`, `ModernCombobox@1.1.3`, `ModernDatePicker@1.0.2`, `ModernCheckbox@1.0.2`, `ModernRadio@1.0.2`, `ModernToggle@1.0.1`, `ModernSlider@1.0.2`, `ModernRating@1.1.0`, `ModernText@1.0.2`, `ModernIcon@1.1.3`, `ModernLink@1.0.1`, `ModernBadge@1.0.0`, `ModernAvatar@1.1.2`, `ModernCard@1.3.0`, `ModernProgressBar@1.0.0`, `ModernSpinner@1.1.0`, `ModernInformationButton@1.0.3`, `ModernNumberInput@1.1.3`, `ModernTabList@1.0.2`, `ModernAttachments@1.5.0`, `ModernDataGrid@1.8.0` (the Table preview control asks to upgrade to it). The Insert pane no longer offers the classic Data table.

Properties these controls accept, checked by pasting YAML into Studio (unknown names are rejected with PA2108): `BarcodeReader` and `AddressInput` take `Font`, `FontWeight`, `FontSize` and `BorderRadius` but no `Fill`, `Color`, `Size`, `AccessibleLabel` or `Radius*`. `Map` takes `BorderRadius`, not `Fill` or `AccessibleLabel`. `PDFViewer` has no `AccessibleLabel` or `TabIndex`. `Audio`, `Video`, `Microphone`, `PenInput` and `AddMedia` take `Fill` and borders but no corner radii; `Microphone` has no `Size`. `ModernAttachments` takes `DropZoneText`, `NoAttachmentsText`, `Font`, `Fill`, borders and `Radius*`, not `Text`, `Color` or `Size`. `ModernLink@1.0.1` takes `URL` (the docs say `Url`) and no `Tooltip`. `BarChart@2.4.0` takes `Items`, `Items.Labels`, `Items.Series1`, `NumberOfSeries`, `ItemColorSet`, `Markers`, `GridStyle`, `ItemsGap`, `MinimumBarWidth`, `X/YLabelAngle`, `Font`, `Size`, `Color`, borders and `AccessibleLabel`, not `Fill` or `FontWeight`. `PieChart@2.3.0` takes `Items.Series` (not `Series1`), `ShowLabels`, `LabelPosition` and `ItemBorder*`, and has no `AccessibleLabel`. A formula holding `: ` (such as `Table({Label: ...})`) must be a block scalar (`|-`) when pasted.

Data Grid (`ModernDataGrid@1.8.0`, what the Insert pane's Table control upgrades to): columns are `ModernDataGridColumn@1.2.0` children with `Variant: Textual` and `IsLocked: true`, properties `FieldDisplayName`, `FieldName`, `FieldVariantName` (`"textualColumn"`), `Text` and `Width`. Studio shows the children last to first. The grid takes `Items`, `Font`, `Size`, `Color`, `Fill`, borders, `Radius*`, `BasePaletteColor`, `ShowSelector`, `Sortable`, `Searchable` and `AccessibleLabel`, not `TabIndex`, `BorderRadius`, `FontWeight`, `HeaderFill` or `RowHeight`; columns have no `Align`, and `Numeric` is not a column variant. A grid over an inline `Table(...)` shows its rows when the app is imported from a file, but a grid pasted into Studio shows empty rows until a field is added in its Fields pane.

Classic icon names: the `Icon.` enum is the display name in PascalCase for most icons (`Icon.EmojiFrown`, `Icon.Printing3D`). Exceptions checked with App checker are in `src/core/icons.ts` (for example the display name "Down" is `Icon.ChevronDown`, "Filter" is `Icon.FilterFlat`, "Menu" is `Icon.Hamburger`, "Apps" is `Icon.Waffle`).

## In the solution .zip

- `CanvasApps/<prefix>_<name>_DocumentUri.msapp`, `..._BackgroundImageUri` (the tile picture), `..._AdditionalUris0_identity.json`.
- `customizations.xml` has a `<CanvasApp>` element: `Name`, `DisplayName`, `Description`, `BackgroundColor`, `AppVersion`, `Tags` (JSON with `primaryDeviceWidth`, `primaryDeviceHeight`, `primaryFormFactor`...), `ConnectionReferences` (the same JSON as LocalConnectionReferences, with `dataSets`), `CdsDependencies` (the flows and environment variables the app needs, `componenttype` 29 for a flow and 380 for an environment variable definition), `DocumentUri`, `BackgroundImageUri`.
- `customizations.xml` `<connectionreferences>`: `connectionreferencelogicalname`, `connectionreferencedisplayname`, `connectorid` (`/providers/Microsoft.PowerApps/apis/shared_sharepointonline`), `iscustomizable`, `promptingbehavior`, `statecode`, `statuscode`.
- `environmentvariabledefinitions/<schema name>/environmentvariabledefinition.xml`: data source variables have `type` 100000004, `apiid` (the connector), `parameterkey` (`dataset` for the site, `table` for a list) and a list variable names its site variable in `parentdefinitionid`. Values, when exported, go in `environmentvariablevalues.json`.
- `solution.xml`: `UniqueName`, `Version`, `Managed`, `Publisher` with `CustomizationPrefix` and `CustomizationOptionValuePrefix`, and the root components.

### What the converter writes, and what Power Apps accepted

Tested 17 December 2026 by importing a generated solution (Solutions > Import solution):

- `solution.xml` with only the canvas app (type 300, by `schemaName`), environment variable
  definitions (type 380, by `schemaName`) and flows (type 29, by `id`) as root components. Connection
  references are not listed as root components (their type number differs per environment), yet the
  import still adds them to the solution from `customizations.xml`.
- No `BackgroundImageUri` or `AdditionalUris` files: the app imports without them and gets the
  default tile.
- `<ConnectionReferences>{}</ConnectionReferences>` on the app: the app carries no data sources yet.
- Environment variable definitions with a `<description>`: the import wizard shows it under each
  site or list picker.
- A flow's JSON needs `schemaVersion` at the top level, next to `properties`.
