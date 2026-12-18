# Moving apps between environments (solutions)

The converter can put the generated app in a Power Platform solution, so the same app moves from
dev to test to prod with each environment pointing at its own SharePoint site and lists.

## Make the solution

```sh
figma2pa <file key> --sharepoint lists.json --solution --publisher Contoso --prefix con --solution-version 1.0.0.0
```

This writes, next to the `.msapp`:

| File | What it is |
| --- | --- |
| `<Solution>_1_0_0_0.zip` | An unmanaged solution: the canvas app, one environment variable per SharePoint site and per list, a connection reference per connector, and any flows. |
| `deploymentSettings.dev.json`, `.test.json`, `.prod.json` | The values for each environment, in the format `pac solution create-settings` writes. Site addresses known from `lists.json` are filled in; list ids and connection ids are blank. |

Use your organization's publisher and prefix (`--publisher`, `--prefix`). Without them the solution uses a
`FigmaToPowerApps` publisher with prefix `fig`.

Names are stable, so a later conversion of the same design updates the same app and variables:

- App: `<prefix>_<appname>_<5 hex>` (as Studio names apps in solutions).
- Site: `<prefix>_<AppName>Site` (`Site1`, `Site2` when lists live on several sites).
- List: `<prefix>_<ListName>List`, a child of its site variable.
- Connection reference: `<prefix>_<AppName>SharePoint`.
- Flow: one per `[flow: Name (...)]` tag in the design, with the same id each time for the same app
  and flow name. The id also depends on the app name, so two apps with a "Send approval" flow do not
  replace each other's flow in one environment.

## Flows

Every flow the screens run (`[flow: ...]` in a layer name, see the README) goes into the solution as a
starter cloud flow: a Power Apps (V2) trigger with the inputs the design passes, and a "Respond to a
Power App" step. The import turns it on. After the import:

1. In Studio, add each flow once (Power Automate pane > Add flow), so the app's `.Run` calls connect.
2. Open the flow in Power Automate and add your own steps before the response.

## Import it

In make.powerapps.com: **Solutions > Import solution**, pick the zip. The wizard:

1. Shows the solution name, publisher and version.
2. Lists the connection references: pick or create a SharePoint connection.
3. Shows each environment variable as a SharePoint site or list picker, with a hint. Leave them blank
   in dev if you like; fill them in test and prod.

Or from the command line, with the Power Platform CLI:

```sh
pac auth create --environment https://yourorg-test.crm.dynamics.com
pac solution import --path Contoso_1_0_0_0.zip --settings-file deploymentSettings.test.json
```

Fill each settings file first:

- `EnvironmentVariables[].Value`: the site address for a `...Site` variable, the list id (a GUID from
  List settings, the `List=` part of the address) for a `...List` variable.
- `ConnectionReferences[].ConnectionId`: the id of a SharePoint connection in that environment
  (Connections, open it, the last part of the address).

## After the first import

The app plays straight away (tested: the imported app opened in the player and in Studio without a
save). If it reads SharePoint lists:

1. Add each SharePoint list (Data > Add data > SharePoint). When Studio offers environment variables
   for the site and list, pick this solution's ones, so test and prod read their own lists. The
   formulas already use the list names, so the screens show data at once. (Not tested yet: whether
   Studio offers existing variables here or makes its own; see "What is and isn't verified".)
2. Export the solution again from dev (managed for test and prod) once the lists are added.

## A pipeline

A GitHub Actions job that imports into test, using Microsoft's Power Platform actions:

```yaml
jobs:
  deploy-test:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: microsoft/powerplatform-actions/actions-install@v1
      - uses: microsoft/powerplatform-actions/import-solution@v1
        with:
          environment-url: ${{ vars.TEST_ENVIRONMENT_URL }}
          app-id: ${{ vars.CLIENT_ID }}
          client-secret: ${{ secrets.CLIENT_SECRET }}
          tenant-id: ${{ vars.TENANT_ID }}
          solution-file: out/Contoso_1_0_0_0.zip
          use-deployment-settings-file: true
          deployment-settings-file: out/deploymentSettings.test.json
```

Azure DevOps has the same steps in the Power Platform Build Tools (`PowerPlatformImportSolution@2`
with `UseDeploymentSettingsFile: true`). Keep tenant values (site addresses, list ids, connection ids)
in pipeline variables or in settings files that stay out of public repositories.

## What is and isn't verified

- Verified (17 December 2026, by importing a generated solution into a dev environment through
  Solutions > Import): the zip is accepted; the wizard lists the connection reference and shows each
  environment variable as a SharePoint site or list picker with its hint; the solution then holds the
  canvas app, the three environment variables, the connection reference and a flow (turned on); the
  app opens in Studio and plays without a save.
- A flow file must be a full flow definition (top level `schemaVersion` and `properties`), or the
  import stops with "Flow clientdata is in invalid format".
- Verified (18 December 2026, same way): a solution made by `--solution` from a design with one
  `[flow: ...]` tag imports with the flow turned on and no warnings. Two solutions whose flows shared
  an id made the second import replace the first flow; flow ids now include the app name.
- Not verified yet: adding the imported flow to the app in Studio, `pac solution import` with a settings file, managed solutions, upgrading an
  already imported version, adding a list in Studio against these variables, and the GitHub Actions
  and Azure DevOps steps above.
- The app does not yet carry its SharePoint data sources bound to the environment variables, so each
  list is added once in Studio (step 2 above). See docs/STUDIO-FORMATS.md for why.
