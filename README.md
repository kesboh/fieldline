# <img src="src/fieldline.svg" width="40" alt=""> Fieldline

Fieldline is an offline PCB trace impedance calculator for microstrip, stripline and coplanar waveguides. Model single-ended traces and differential pairs, inspect the cross-section, and find a width or gap for a target impedance. The browser and Windows editions share one self-contained HTML file and calculate locally.

[Download standalone HTML](https://raw.githubusercontent.com/kesboh/fieldline/main/dist/index.html) · [Download Windows x64 EXE](https://github.com/kesboh/fieldline/raw/refs/heads/main/desktop/dist/Fieldline.exe) · [ZIP with notices](https://github.com/kesboh/fieldline/raw/refs/heads/main/desktop/dist/Fieldline-WebView2-win-x64.zip)

![Fieldline showing a 370 µm coated microstrip calculated at 50.14 Ω](docs/fieldline.png)

## Run

- Save [dist/index.html](dist/index.html) using GitHub’s **Download raw file** button, then open it in Chrome or Edge. You can also put that one file on a static host. It includes its own styles, scripts, worker and licenses. A server policy must allow its inline script and styles and a blob worker.
- On Windows x64, run `Fieldline.exe` directly. It needs the [Microsoft Edge WebView2 Runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution). No companion DLL is needed.
- For a local HTTP preview, run `npm start` and open [127.0.0.1:4174](http://127.0.0.1:4174/). Set `TRACE_PORT` to choose another port.

## Use

Fieldline opens with a coated microstrip (G004). Select single-ended or differential, construction and reference. Add or remove layers to select composite variants. Layer colors match the cross-section. The editor uses height and Dk, and imported material types are preserved in case JSON. Select a dimension on the drawing to edit its value. The first layer in each stack is nearest its trace. For broadside pairs, the middle stack starts at the lower trace. Lengths are stored in metres. Changing the display unit preserves the geometry.

- The mask is conformal. Fieldline estimates taper from foil thicknesses of 9–140 µm. Custom ΔW can be negative if the conductors remain separate. The opposite face is W − ΔW.
- The compact cross-section stays centered. Click a dimension to focus its input. Each dielectric height field shows the selected length unit beside its value. **Potential** starts off. Turn it on to see equal-voltage contours for a single +1 V signal or +1 V and −1 V signals with a common 0 V reference.
- **Results** opens by default. Set the target, allowed deviation and routing grid in **Design target**. New cases use ±10% and 5 µm.
- **Find width** or **Find gap** searches within **Limits**, then calculates impedance at nearby grid points. Compare **Current** and **Proposed** before applying one. The continuous search stops within 0.05 Ω or 0.1% of the target, whichever is larger. The applied grid point can have a larger residual. The target band checks nominal impedance only.
- Use the sliders above the analysis pane to set sweep bounds or tolerance variables. When you open **Sweep**, calculations include the current point and run automatically up to 16 requested points. Select a plotted sample to apply it. Larger sweeps support up to 128 points plus the current point. **Process variation** includes nominal plus one-at-a-time bounds or up to 256 corners. These samples cannot establish yield or guarantee extrema.
- **New case** starts a fresh default design. **Save case** (Ctrl S) creates a local snapshot. Use the case name in the header to manage snapshots and **Compare** to recalculate them. The current valid design and snapshots use local storage when available. A hosted origin, a local file and the desktop profile have separate storage. Clearing the profile may remove cases.
- Use **Export** for backups and transfers. **Open** (Ctrl O) reads individual cases, report inputs and JSON collections, then recalculates results. The six [edited examples](tests/edited.json) can be opened together. Fieldline exports JSON collections in format version 2. CSV results, analysis tables and SVG sections are also available. Ctrl Z and Ctrl Y undo and redo edits.

## Model and validation

For coplanar lines, ground width and clearance are measured at the base face. Each ground follows the adjacent trace’s base orientation and total ΔW, including unlinked pairs, explicit foil estimates and custom reverse tapers. The ground thickness remains independent when supplied in a case file. A 400 µm base with ΔW of 25.4 µm gives a 374.6 µm opposite face. Existing coplanar cases recalculate using this geometry.

Fieldline supports 82 geometry presets. Its lossless quasi-TEM model uses scalar dielectric constants, ideal copper with finite thickness, and external inductance. It does not model copper roughness, frequency-dependent loss, dispersion or via fences.

The solver uses linear triangular finite elements. Graded rows follow copper edges and dielectric interfaces. Mask permittivity is sampled within elements. It solves the dielectric and vacuum electrostatic problems for each excitation with preconditioned conjugate gradients. Exterior artificial boundaries are grounded except on unbacked CPW, where they have zero normal flux. The two runs use mesh density factors 1.15 and 1.9 with exterior spans 24 and 48. The calculator extrapolates the two capacitance matrices assuming second-order energy error and solves Z C Z = L with L = inverse(Cvac) / c². The readout uses Z₀ or the differential port impedance. Odd and even values require numerical exchange symmetry.

**Grid change** is the largest relative change of raw reported port impedances between runs. The solver rejects changes of 4% or more, invalid geometries, excessive meshes, failed iterations and nonphysical matrix energies. Grid change is a diagnostic. Singular corners and sampled mask boundaries may reduce convergence order.

Regression tests check impedance and the characteristic impedance matrix for all 82 presets and six edited designs against saved Fieldline results. The tests also check the matrix identity Z C Z = L and independently calculated unbacked coplanar impedances. Confirm critical designs with your fabricator.

The [Sierra comparison](comparison/index.html#test) includes 16 coplanar cases, before and after results, five independent unbacked checks, and a ground-width sweep. See [comparison notes](comparison/README.md) for reproduction steps and limitations.

## Build and test

[GitHub Actions](https://github.com/kesboh/fieldline/actions/workflows/ci.yml) runs the tests on every push and pull request and checks that `dist/index.html` matches the source. When changing the app, run `npm run build` and commit the updated HTML alongside your changes.

After tests pass on `main`, the Windows job rebuilds the standalone EXE and ZIP, checks the archive and embedded HTML, and verifies all 55 comparison cases. It commits changed downloads only if `main` still points to the tested commit.

Use Node.js 22.12 or later. The normal build has no npm dependencies. To refresh the Windows icon after editing [fieldline.svg](src/fieldline.svg), run `node scripts/icon.mjs` with the optional `sharp` package installed.

```powershell
npm run build
npm test
./desktop/build.ps1
```

To build the Windows EXE, use Visual Studio 2022 or newer with the Desktop development with C++ workload and Windows SDK. Build Tools also works. Run the script in an x64 developer PowerShell or let it locate Visual Studio. The first build downloads and verifies the pinned WebView2 SDK in `desktop/.build`.

The build embeds the HTML and license notices, links the WebView2 loader and C++ runtime statically, and writes `desktop/dist/Fieldline.exe`. The optional ZIP includes a readable copy of the notices.

Run `npm test` to build the HTML and check the solver and workflows. Run `node scripts/edited.mjs` to print the example input collection.

The optional Windows UI checks use temporary profiles, local debugging ports and the installed Chrome or WebView2. Run from this directory after building.

```powershell
node scripts/smoke.mjs
node scripts/smoke.mjs --hosted
node scripts/smoke.mjs --desktop
```

The desktop check verifies the embedded HTML and runs the EXE alone in a fresh directory with a separate temporary profile. The browser checks also produce screenshots under `dist`. WebView2 capture is optional with `--screenshot`.

## Sources and notices

The UI styles, toolbar icons, Windows host, preview server and build approach derive from Bareboard revision `aa6a1d4`. This project uses [GPL-3.0-or-later](LICENSE) with the [Bareboard MIT notice](LICENSE-Bareboard.txt). The Windows package includes the SDK notices in `LICENSES.txt`.
