# Fidelity corpus

Designs the fidelity test (`npm run fidelity`, see the main README) converts and compares with Figma.

| File | What it covers |
| --- | --- |
| `dashboard.json` | Desktop dashboard: space-between top bar, unnamed search box, KPI cards sharing the width, a table whose rows change text and pill colors per row |
| `mobile-form.json` | Phone form: stretching inputs in vertical auto layout, a centered nav title, a bottom bar pinned to the bottom |
| `../fixture.json` | The unit-test sign-in screen: header, sidebar nav list, card with inputs, toggle, button, rich text |

`dashboard.json` and `mobile-form.json` are synthetic: `node test/corpus/synthetic.mjs` computes each layer's position with Figma's auto layout rules. Real files go here only when they are public (for example Figma Community files under a licence that allows it). Private designs stay outside the repo; pass their folder to the test instead.

`baseline.json` is the current score of each frame; `node test/fidelity.mjs --update-baseline` rewrites it.
