# Feminist Index

A static, source-linked website for comparing women's rights, statistical outcomes and public opinion across 234 countries and territories plus all 50 US states. **All 21,300 initial observations are intentionally blank.** No country scores are invented. The name, weights and scoring functions are editable proposals, not an official index.

## Run on your computer

1. Extract the ZIP into a folder named `FeministIndex`.
2. Open that folder in VS Code. Open Terminal → New Terminal.
3. Run `python -m http.server 8000` (on Windows, `py -m http.server 8000` also works).
4. Visit <http://localhost:8000> in your browser. Stop the server with Ctrl+C.

Do not double-click `index.html` directly: browsers may block `fetch()` for local files. No packages, Node.js, database, external fonts, API keys or backend are needed. Python is only a convenient local HTTP server; GitHub Pages serves the site without Python.

## Publish on GitHub Pages (free public repository)

1. Sign in to <https://github.com/> and create a new **public** repository named `feminist-index` at <https://github.com/new>.
2. Upload the **contents** of the extracted `FeministIndex` folder into the repository root. Do not upload the ZIP itself or nest the folder inside the repo. Include `index.html`, all other HTML/JS/CSS/JSON/SVG files, `README.md` and `.nojekyll` (optional; tells Pages not to process the files through Jekyll). Commit to `main`.
3. Open the repository's **Settings → Pages**. Under Build and deployment, choose **Deploy from a branch**, then `main` and `/ (root)`, and Save.
4. When GitHub reports a successful deployment, the site will be at `https://YOUR-USERNAME.github.io/feminist-index/`. The exact URL appears in Pages settings.
5. Future edits: commit the changed files to `main`. GitHub Pages publishes the updated version. The repository and website data are public; do not include confidential data, credentials or private source notes.

Official instructions: <https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site> and <https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>.

Alternatively use Git locally after creating the empty GitHub repository:

```bash
git init
git add .
git commit -m "Initial Feminist Index website"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/feminist-index.git
git push -u origin main
```

## File structure

| File | Purpose |
|---|---|
| `index.html` | Searchable, scrollable rankings and interactive overview map |
| `country.html` | Individual profile and clickable rights cards |
| `compare.html` | Two jurisdictions side by side |
| `sources.html` | Evidence page, selected category highlighted and scrolled into view |
| `methodology.html` | Scoring methodology and all category definitions |
| `editor.html` | Local editor, JSON import and export |
| `style.css` | Responsive dark/light appearance |
| `script.js` | Navigation, rendering, data validation, calculation and editor |
| `categories.json` | Named category definitions, options, weights and numeric rules |
| `countries.json` | Alphabetical dictionary of jurisdictions and observations |
| `settings.json` | Ranking threshold, provisional threshold, source requirement |
| `map.json` | Local simplified geographic paths from Natural Earth |
| `favicon.svg` | Site icon |

## Entering data

### Option A — browser editor (recommended)

Open **Data editor**, pick a jurisdiction and category, choose the value, and enter the source as JSON. For a simple link paste `https://example.org/report` directly (a quoted JSON string works too). For more detail use an object or an array. Click **Save observation to draft** for each entry. The draft remains in the current tab only. Click **Download countries.json** before leaving. Replace the existing data file in your local folder or repository. Import your latest exported file in the editor to resume a previous draft. The public site is read-only; a visitor's local draft cannot change public data.

### Option B — directly edit JSON

Search for a country name and its category in `countries.json`. The structure is:

```json
{
  "Example jurisdiction": {
    "abortion": [null, ""],
    "pay gap": [null, ""]
  }
}
```

These are **fictional syntax examples**, not real observations. Replace each pair as desired:

```json
"abortion": ["life or health", "https://example.org/law"],
"pay gap": [0.15, {"title": "Wage survey", "url": "https://example.org/report", "year": 2025, "page": 42, "note": "Median hourly earnings"}]
```

For multiple sources:

```json
"right to vote": ["equal", [
  {"title": "Electoral law", "url": "https://example.org/law", "section": "12"},
  {"title": "Election report", "url": "https://example.org/report", "year": 2025}
]]
```

For historical records, optionally add a third element (an array of previous observations). History is displayed on the sources page; only the current pair affects the current score.

```json
"abortion": ["life or health", "https://example.org/current", [
  {"date": "2000-01-01", "value": "illegal", "source": "https://example.org/old-law"}
]]
```

`null` and `""` mean unknown. `0` is valid numeric data. Numeric percentages are entered as fractions (15% = `0.15`) unless the category's units specify something else. For positive pay/wealth gaps, use `(male - female) / male`; negative values represent women's advantage. For US states, use the names ending in ` (US)`. The national US entry is independent. Keep valid JSON (double quotes, no trailing comma or comments).

## Adding categories and jurisdictions

Add a new key to `categories.json`, with a unique category name. Use an existing group or create a new group; the site automatically adds cards, source sections and comparison rows. Existing observations remain correctly associated by name, regardless of key order. You do **not** have to add blank entries for the new category to every country: missing keys are treated as unknown.

Example categorical category:

```json
"example right": {
  "group": "Civil and political rights",
  "weight": 1,
  "type": "categorical",
  "options": {"denied": 0, "restricted": 0.3, "equal": 1},
  "dimension": "Legal rights",
  "description": "Define exactly what is being measured."
}
```

Example numeric category:

```json
"example prevalence": {
  "group": "Violence and personal safety",
  "weight": 1,
  "type": "number",
  "units": "fraction (0 to 1)",
  "min": 0,
  "max": 1,
  "formula": {"kind": "inverse_power", "power": 4},
  "dimension": "Statistical outcomes"
}
```

Supported numeric formulas (all outputs clamped to 0–1):

| kind | Rule |
|---|---|
| `gap` | 1 − max(0, x) |
| `inverse_power` | 1 − x^power |
| `target` | x / target |
| `inverse_scale` | 1 / (1 + x / halfScore) |
| `inverse_ratio` | 1 / max(1, x) |
| `identity` | x |
| `linear` | slope × x + intercept |

Use `null` for an unbounded min or max. For entirely new functions, add a named case to `applyFormula()` and `formulaText()` in `script.js`; the site never evaluates arbitrary code from JSON.

To add a country/territory/state, add a key to `countries.json`, e.g. `"New jurisdiction": {}`. The site will display it automatically; a map path is optional. If you rename an existing category, migrate the corresponding data keys too. No external source searches or automatic data collection are performed.

## Score and ranking settings

- Scores = round(100 × weighted mean of available valid observations). No score if nothing valid with positive weight exists.
- Rank uses the unrounded mean; tied means receive the same rank. Score coverage is based on weights, not the number of indicators. All dimensions use the same weighting method.
- `minimumRankCoverage`: default 0, can be 0.5 or 1 to require 50% or complete weighted coverage. Unranked scores remain visible.
- `provisionalCoverage`: default 0.8; scores below it are labeled provisional.
- `requireSourceForScore`: default false; set true to exclude observations without a source record. This only checks presence, not accuracy or accessibility of the source.
- Different weights are allowed per category. Zero weight excludes a category from the weighted average.
- Several scores reward female advantage as full credit; change the formulas if you prefer symmetric equality. A category value with a score of 100 is not a guarantee that all real-world conditions are equal.

## Geographic data and limitations

The geographic roster exactly reproduces the original `country_stats` names plus the 50 US states. This includes the aggregate Caribbean Netherlands entry but not its individual islands. The overview map is simplified from the bundled Natural Earth low-resolution dataset (public-domain geographic data, <https://www.naturalearthdata.com/about/terms-of-use/>). 173 shapes are available for included names, with older boundaries and a few name aliases. No individual US state paths are included. The ranking table includes all 284 names regardless of map coverage; the map is illustrative, not a position on territorial recognition. The website has no live synchronization, authentication or public editing backend.
