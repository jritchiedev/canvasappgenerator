# Publishing the plugin to your Figma organization

A private organization plugin shows up for everyone in your Figma organization under **Plugins** with
no manifest import. Figma does not review private organization plugins, so it is live as soon as you
publish.

**You need:** the Figma desktop app (Windows or macOS) and an **Organization** or **Enterprise** Figma
plan (Education works too). On a Professional or Starter plan the "Publish to: Organization" option is
not offered; keep using the plugin as a development plugin (README, Quick start) instead.

## 1. Build and check

```sh
npm ci
npm run publish-check
```

Everything should say `ok` except the plugin id until step 2 is done.

## 2. Get the plugin id

The manifest still has the development id `figma-to-powerapps-dev`. Figma assigns the real id:

1. In the Figma desktop app open any design file, then **Plugins > Development > New plugin…**.
2. Choose **Figma design**, name it **Figma to Power Apps**, pick **Custom UI**, and save it anywhere.
3. Open the `manifest.json` Figma created and copy its `"id"` (a long number).
4. Paste that number into this repository's `manifest.json` as `"id"`, then delete the folder Figma created.
5. In Figma, **Plugins > Development > Manage plugins in development**: remove the old
   "Figma to Power Apps" entry, then **Import plugin from manifest…** and pick this `manifest.json`.
6. Run `npm run publish-check` again: it should say **Ready to publish**. Commit the new id.

## 3. Publish

1. Open a design file in the desktop app. Figma menu > **Plugins > Manage plugins**.
2. Next to **Figma to Power Apps**, click the menu and choose **Publish**.
3. **Describe your resource** (copy from below):
   - Name: `Figma to Power Apps`
   - Tagline: `Turn Figma frames into a working Power Apps canvas app.`
   - Description: see *Description* below.
   - Category: **Design tools** (or Development).
4. **Choose some images**: icon `publish/icon.png` (128 × 128), thumbnail `publish/cover.png`
   (1920 × 1080). Skip the playground file and carousel.
5. **Data security** (optional form): the plugin sends nothing anywhere; it has no network access, and
   everything it reads stays in the file and in Figma's plugin storage on your machine.
6. **Add the final details**:
   - **Publish to: Organization** (not Community).
   - Publish as: yourself.
   - Support contact: your email.
   - Network access shows **No access**.
7. Click **Publish**.

## 4. Check it

On a computer (or Figma account in your organization) that never imported the manifest: open a design
file, **Plugins**, search "Figma to Power Apps", run it, select a frame, **Check design**, then
**Convert**.

## Updating it

After each phase, bump `version` in `package.json`, run `npm run publish-check`, then in Figma
**Plugins > Manage plugins > Figma to Power Apps > Publish new version**. Keep the same id. Add a line to
the release notes field saying what changed.

## Description

> Design in Figma, get a Power Apps canvas app.
>
> Select your screens and click **Check design** to see, layer by layer, what Power Apps cannot show the
> way Figma does (fonts, blurs, blend modes, lists without auto layout, text that will not reflow, huge
> pictures), each with a one-line fix and a link that selects the layer.
>
> Then **Convert**: screens become Power Apps controls with auto layout, galleries, buttons, inputs,
> toggles, pictures and responsive sizing; Figma variables become App.Formulas; prototype links become
> navigation. **Download app** gives one .msapp file to open in Power Apps (Apps > Import app). The
> **Data checklist** lists every gallery, input and button that still needs a data formula.
>
> No network access: nothing leaves your machine.

## Refreshing the images

`publish/art.html` is the source of both images. After editing it, run `npm run publish-art`
(needs Playwright with Chromium).
