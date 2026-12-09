# SiteDraw

Measure a building on site and leave with planning-ready existing drawings. Runs in the browser with nothing to install, and as an Android app.

**Open the app in a browser:** https://enquiries-eng.github.io/sitedraw/ (once GitHub Pages is switched on, see below)

**Download the Android app:** https://github.com/enquiries-eng/sitedraw/releases/latest/download/SiteDraw.apk

## What it does

### Version 1: measured survey to drawings

- **Surveys kept on the device.** Each survey holds floors, rooms, elevations, sections and photos. It works with no signal on site. Back it up to a `.sitedraw` file to move it to another device.
- **Sketch, then measure.** Start a room from a rectangle, L-shape, bay front or chimney breast, or tap the corners yourself. Then measure each wall corner to corner. Whole numbers are millimetres; `3.45` is read as metres.
- **Bluetooth lasers.** Connect a Leica DISTO or Bosch GLM / PLR Bluetooth laser. Each reading goes into the selected box, or the selected wall, then moves on to the next unmeasured wall. Any laser with a keyboard (HID) mode also works: pair it like a keyboard and it types into the selected box.
- **On-site checks.** As you measure, SiteDraw walks round the walls and reports how far the room fails to close. Green: closes. Amber: small error. Red: re-measure. Grey: walls still to measure. The **Site check** on the Plans tab lists every room that still needs attention before you leave.
- **Diagonals.** Add corner-to-corner diagonals for rooms that aren't square. A least-squares adjustment then fits every measurement and shows which walls disagree.
- **Doors, windows and openings.** Distance from the corner, width, height and sill. Doors have a hinge side and swing. Each can be marked existing, to be blocked up, or new.
- **Ceiling heights** per room, with a note for sloping ceilings.
- **Wall thickness** per wall, and whether it's external. Defaults: 100 mm internal, 275 mm cavity external.
- **Photos** taken in the app, pinned to the plan where they were taken, with notes.
- **Arrange plan.** Drag rooms into place, rotate them, and **join** a room to its neighbour across a measured wall thickness, lined up at either end or the centre.
- **PDF sheets.** Titled A4, A3, A2 or A1 sheets at 1:50, 1:100 or 1:200 (best fit chosen automatically). They include a title panel (practice, project, address, client, drawing, status, scale, date, drawn / checked, drawing number and revision), a scale bar, a north point and standard notes.
- **DXF for CAD.** AutoCAD R12 DXF in millimetres, with layers `A-WALL`, `A-WALL-NEW`, `A-WALL-DEMO`, `A-DOOR`, `A-GLAZ`, `A-DIMS`, `A-TEXT`, `A-ROOF`, `A-GRND`, `A-SECT`, `A-LEVL` and `A-ANNO`. It opens in AutoCAD, DraftSight, BricsCAD, LibreCAD, Vectorworks and most other CAD.
- **Area schedule.** Room areas, net internal area and gross internal area (GIA) per floor, as a PDF sheet or a CSV file.

### Version 2

- **Elevations.** Pick a gable end, eaves front, hipped or flat roof, enter the measured width, eaves and ridge heights, or enter measured outline points for anything else. Add doors and windows, with level markers and an overall dimension.
- **Sections.** Cut through the measured plans in either direction. Floor levels, slabs, ceiling heights, cut walls and a pitched or flat roof are drawn. Section marks appear on the plans.
- **Space standard check (NDSS).** Group rooms into a dwelling, set bedspaces and storeys, and check overall GIA, double and single bedroom areas and widths, built-in storage, bedspace count and ceiling height (2.3 m over 75% of the floor area).
- **Proposed drawings.** Mark rooms as new and walls or openings as to be removed or new. Then switch between *Existing* and *Proposed* drawings. New walls are shaded lighter, removed walls are shown dashed, and areas are recalculated.
- **Phone depth sensor (ToF).** In the Android app, on phones with a time-of-flight depth sensor that Android lets apps use, **Phone ToF** (top bar) or the **ToF** button on a wall opens a depth view with a crosshair. It returns the distance to the point under the cross into the selected box or wall. It's best from 0.3 to about 4 m on matt surfaces, and is typically within 1–2%. Use the laser for critical dimensions. The button only appears on phones that support it.
- **Camera measure (AR).** On ARCore Android phones in Chrome, a camera tape measure fills a wall length by marking two points.
- **Desk and phone.** The same app works on a phone on site and on a computer at the desk for tidying up and exporting.

## Using it

1. **New survey**, then fill in the title block on the **Details** tab.
2. **Plans → Add room.** Pick a starting shape, then measure each wall on the **Walls** tab. Mark external walls. Add doors and windows, the ceiling height and photos.
3. Watch the status line. Fix anything red before you leave site. Use the **Site check** list.
4. **Arrange plan.** Select a room, then **Join to another room** and choose the two walls that face each other and the wall thickness.
5. Add **elevations** and **sections**, and dwellings on **Areas & NDSS** if needed.
6. **Export.** Choose Existing or Proposed, sheet size and scale, then download the PDF, DXF or CSV.

**Try the example** on the first screen opens a measured two-storey terrace to explore.

## Limits

- Bluetooth lasers: the Leica and Bosch protocols follow their known Bluetooth LE services but have not been tested with every model. Test with your own meter before relying on it. Keyboard mode is the fallback. Web Bluetooth needs Chrome or Edge, so not Safari or Firefox.
- Phone ToF: only phones whose depth sensor is open to apps show the button. Many recent phones have dropped ToF sensors, and some makers keep them for their own camera app. Shiny, dark or glass surfaces and long distances give no reading.
- The camera measure needs Chrome on an ARCore phone. It does not work inside the Android app's web view, and it is less accurate than a laser.
- No cloud sync yet. Surveys stay on the device; use **Back up survey** to move them.
- Elevations are drawn from what you enter, not generated from the plans. Sections assume flat ceilings at each room's height.
- NDSS: widths are taken across each room's overall shape, so L-shaped rooms can read wide. Headroom under 1.5 m and wardrobe allowances aren't adjusted for. Check results against the published standard.
- Drawings are only as good as the measurements. Check critical dimensions on site.

## Development

```bash
npm install
npm test          # geometry, drawings, PDF, DXF, areas and NDSS tests
npm run build     # builds dist/ (Android) and docs/ (GitHub Pages)
npx serve docs    # or any static server
```

Plain JavaScript modules bundled with esbuild, with no framework. Main parts:

- `src/engine/` holds the drawing engine, with no browser code. Room solving (`solve.js`), the data model (`model.js`), plans, elevations and sections, sheet layout, and the PDF, DXF and SVG writers.
- `src/ui/` holds the screens.
- `src/laser.js` handles Bluetooth lasers through `@capacitor-community/bluetooth-le` (Web Bluetooth in browsers, native in the app).
- `src/ar.js` is the WebXR camera measure.

### Publishing

Each push to `main` runs `.github/workflows/check-and-build.yml`. It:

1. runs the tests,
2. builds the web app and publishes `docs/` to the `gh-pages` branch,
3. builds a debug Android APK and publishes it as `SiteDraw.apk` on the **latest** release, so the download link above always gets the newest build.

To switch on the web version, go to **Settings → Pages**, set **Source: Deploy from a branch**, choose **`gh-pages`** and `/ (root)`, then save.

To install the APK, download it on the phone, open it, and allow installs from that source when Android asks.
