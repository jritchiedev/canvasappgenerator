# Fidelity corpus

Designs the fidelity test (`npm run fidelity`, see the main README) converts and compares with Figma.

| File | What it covers |
| --- | --- |
| `dashboard.json` | Desktop dashboard: space-between top bar, unnamed search box, KPI cards sharing the width, a table whose rows change text and pill colors per row |
| `mobile-form.json` | Phone form: stretching inputs in vertical auto layout, a centered nav title, a bottom bar pinned to the bottom |
| `../fixture.json` | The unit-test sign-in screen: header, sidebar nav list, card with inputs, toggle, button, rich text |
| `community-dashstack.json` | Three admin dashboards from a real UI kit: sidebars, charts drawn as vectors, tables, photo avatars (see credits) |
| `community-login-register.json` | Three phone sign-in and sign-up screens from a real kit: component inputs, gradient buttons, a starry gradient background (see credits) |

`dashboard.json` and `mobile-form.json` are synthetic: `node test/corpus/synthetic.mjs` computes each layer's position with Figma's auto layout rules. Real files go here only when they are public (for example Figma Community files under a licence that allows it). Private designs stay outside the repo; pass their folder to the test instead.

Real files are saved with the plugin's **Fidelity testing > Save test snapshot** and made smaller with `node test/corpus/trim.mjs <in> <out> --frames "A,B"` (fewer frames, smaller pictures).

`baseline.json` is the current score of each frame; `node test/fidelity.mjs --update-baseline` rewrites it.

## Credits

The two `community-*.json` files are derived from free Figma Community files under the [Creative Commons Attribution 4.0 licence (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/). Changes: a few frames were kept, the layers were saved as Figma REST JSON with pictures exported from Figma and some made smaller, and a picture of each frame was added. No endorsement by the creators is implied.

- `community-dashstack.json`: "DashStack - Free Admin Dashboard UI Kit" by Seju, https://www.figma.com/community/file/1324762163080748317
- `community-login-register.json`: "20 Screen Login & Register Mobile App" by Ali Husni Majid, https://www.figma.com/community/file/1370757927948360864
