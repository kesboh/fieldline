# Coplanar comparison

Open [the report](index.html#test) for the 16 original coplanar cases. Use [coplanar.json](coplanar.json) to import those cases. [coplanar.csv](coplanar.csv) lists primary impedances and [metrics.csv](metrics.csv) contains the shared electrical outputs for the entire 55-case set.

## Reproduce

Run these commands from the project root with Node 24. The script reads recorded outputs from the [Sierra calculator](https://www.protoexpress.com/tools/pcb-impedance-calculator/) and recalculates the local results. It needs no account or network connection. The verification step also expects the Windows package built by `./desktop/build.ps1`.

```powershell
node comparison/compare.mjs
node comparison/verify.mjs
```

The original cases are in `compare.mjs` and `additional.mjs`. The historical local impedances in `rectangular.json` predate the ground taper. The extra width and air controls in `sensitivity.mjs` are separate from the 55 cases. Percent differences use Sierra as the denominator unless a table explicitly identifies the boundary element reference.

## Independent checks

- `free_space.py` solves the five bare unbacked geometries and the width sweep using boundary elements in unbounded air. The input dimensions are fixed independently of the JavaScript model. Constant-charge panels use cosine spacing, midpoint collocation and exact logarithmic panel integrals. An unknown common potential enforces net charge neutrality. External inductance comes from the inverse vacuum capacitance matrix divided by the square of the speed of light. A reflected image series models the laterally infinite dielectric slab between two air regions. The script handles the fixed symmetric fixtures only.
- The boundary element calculation checks the specified cross-section. Sierra’s internal ground construction and exterior conditions are unconfirmed. Differences are relative to other calculations. Physical accuracy requires measurement.

To refresh the boundary element data, run `python comparison/free_space.py` with Python and NumPy, then regenerate the report with `node comparison/compare.mjs`.
