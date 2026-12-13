# Methodology

All formulas live in `src/core` and are covered by unit tests (`npm test`).
Distances are in km, frequency in MHz, heights in metres unless stated.

## 1. Path and terrain

The great-circle path between A and B is sampled every ~120 m (30 to 400 samples). Elevation comes from the bundled Copernicus 90 m tiles for Peru and the Open-Meteo service elsewhere (see section 8). [Copernicus GLO-90](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) is a digital surface model. Its elevations can include buildings and vegetation, but individual obstacles may be unresolved. Adding full building heights to surface elevations can double-count obstacles.

## 2. Earth curvature

Radio waves bend slightly in the atmosphere, so the path is drawn on an effective earth radius `k · R`, with `k = 4/3` for a standard atmosphere. The bulge at a point d1 km from A and d2 km from B is:

```
bulge = d1 · d2 / (12.74 · k)   [m]
```

It is added to the terrain, so what you see is what the radio sees.

## 3. Fresnel zone

The first Fresnel zone radius at that point is:

```
r1 = 17.32 · sqrt( d1 · d2 / (f_GHz · (d1 + d2)) )   [m]
```

Common practice asks for at least **60 % of r1 free of obstacles** (the dark core in the chart). That is the pass mark used for the verdict.

## 4. Link budget

```
EIRP      = Ptx + Gtx − Ltx
FSPL      = 32.44 + 20·log10(d) + 20·log10(f)
Prx       = EIRP − FSPL − Ldiffraction − Lextra + Grx − Lrx
FadeMargin = Prx − RxSensitivity
```

A fade margin of **15 dB or more** is treated as healthy; below that, the link is marked marginal.

## 5. Obstruction (diffraction) loss

The point with the lowest clearance ratio is treated as a single knife-edge obstacle. With `h` the height of the obstacle above the direct ray and `λ` the wavelength:

```
v = h · sqrt( 2 (d1 + d2) / (λ · d1 · d2) )
J(v) = 6.9 + 20·log10( sqrt((v − 0.1)² + 1) + v − 0.1 )   for v > −0.78, else 0
```

(ITU-R P.526 approximation.) For paths with several peaks this is **conservative-to-approximate**; it is not a full Deygout or Epstein-Peterson multi-edge model.

## 6. Availability

Yearly availability uses the Vigants-Barnett multipath model:

```
P_outage ≈ 6.0e-7 · C · f_GHz · d³ · 10^(−FadeMargin / 10)
```

with terrain factor `C` = 4 (smooth or over water), 1 (average), 0.25 (mountainous or dry). A blocked path reports 0 %.

## 7. "Raise both masts by X m"

A bisection search finds the smallest uniform height increase (up to 200 m) at which the worst clearance reaches 60 % of the first Fresnel radius. The test suite verifies that applying the suggested increase really fixes the path.

## 8. Repeaters and multi-hop routes

A route has up to ten repeaters between A and B. Each hop has its own profile and is analysed as a single link.

**Assumptions**

- Every hop uses the global radio settings: TX gain = *Antenna gain A*, RX gain = *Antenna gain B*, same power, frequency and sensitivity.
- Repeaters are **active** (receive on one hop, retransmit on the next) and each hop is assumed to use a **different channel**, so self-interference and co-channel effects are not modelled.
- Each repeater has its own mast height (default 15 m).
- **Route verdict** = the worst hop. The headline is that hop's explanation, prefixed with its name (for example "A → R1").
- **End-to-end availability** = the product of the hop availabilities, because the hops are in series. This assumes fading on different hops is independent, which is optimistic for hops that share weather.
- The chart's horizontal axis is **distance along the path**. With repeaters off the A–B line this is longer than the straight line, and the "Total distance" metric says so.
- With two manual repeaters, the order is the one that gives the **shorter total path**, so it does not flip when you drag a repeater off-axis.

**Suggestions.** The planner uses the complete set of sampled sites and filters pairs by the verdicts of the outer hops. It retains marginal outer hops until an earlier fallback exists. The bounded two-repeater method below is the research baseline.

Candidate generation on the A–B line uses slices of the loaded profile with distances rebased to zero. The planner then samples the shortlisted hops independently before displaying suggestions.

1. Try **1 repeater** at every interior sample (keeping a minimum hop length). Try **2 repeaters** only if no 1-repeater option is fully viable. Two are never offered when one is enough.
2. For each count, try repeater mast heights from a ladder (10, 15, 20, 30, 45 m) and **stop at the lowest height that works**.
3. "Works" means every hop is *viable* (60 % Fresnel clearance and 15 dB fade margin).
4. Rank by end-to-end availability, then by the weakest-hop fade margin, and return up to three options kept at least 8 % of the path apart.
5. If nothing is fully viable, the best *marginal* options are returned and labelled as partial improvements. If nothing beats a blocked path, the tool says so and points to manual placement.
6. For pairs, candidates are an even thinning plus the highest local peaks, so a narrow ridge top is not skipped.

**Where the elevations come from.** If every point of a profile lies inside the bundled Copernicus tiles, elevations are read locally (bilinear, pixel values at pixel centres) with no network. Otherwise the whole request goes to the Open-Meteo elevation service, which serves the same dataset; a profile is never stitched from both. Inside the bundled area the off-line search therefore costs no API requests at all. Bilinear sampling differs slightly from the service's own; on four points around Arequipa the two agree within a few tens of metres, comparable to the DEM's own vertical error. At a tile seam the interpolation clamps to the edge pixel instead of reading the neighbouring tile.

**Paradigm**

- **On the line:** exhaustive search (brute force) over a bounded candidate set, with iterative deepening and memoisation. Not greedy, not divide and conquer, not a metaheuristic.
- **Off the line:** a heuristic filter-and-refine funnel (corridor, coarse grid, network-free pre-score, verification of a few finalists on real terrain).

**Complexity and exactness**

Let `n` be the number of samples (at most 400), `C ≤ n` the candidate sites, `P ≤ 90` the candidates used for pairs and `H = 5` the mast heights. Scoring one hop is `O(n)`: the mast-height bisection is switched off inside the loop because it costs about 30 times more.

- One repeater: `O(H · C · n)`, which is `O(H · n²)`.
- Two repeaters: `O(H · P² · n)`. The hop from A and the hop to B are memoised per `(slice, mast heights)`, so each pair adds only one new `O(n)` hop. Without the cap on `P` this would be `O(H · n³)`.
- Because the search deepens by repeater count and mast height and stops at the first viable layer, the common case is far cheaper than the worst case.
- It is **not** a metaheuristic: it is deterministic and exhaustive over the candidate set. It is optimal for one repeater, and for two when `C ≤ P`. Above that the candidate set is pruned by thinning plus local peaks, never the scoring. The test suite checks both claims against an independent brute force.

**Extending the search with a graph.** When neither short search finds a viable route, the planner searches a directed graph in profile order. It stores the best path to each site after a fixed number of hops and for a fixed common height. Extending a path multiplies its availability by the new hop's availability and takes the smaller margin. Both operations preserve the ranking for a shared suffix in exact arithmetic. The code breaks ties on the floating-point scores it computes. The first completion at a given height minimizes hop count, and taller heights need to save at least one hop. The extended search returns one viable route. If none exists, the planner can still show the short search's marginal alternatives.

Let C include the two endpoints, n be the profile sample count, H the number of permitted heights, and K the repeater limit. Each edge costs O(n log(H + 1)) to check because the search first tests the highest mast and then finds the first viable height by binary search. Feasibility is monotone under the current clearance and link-budget model, and diffraction loss is zero for viable hops. At most O(C²) edges are tested. For each height the implementation scans at most K + 1 layers with O(C²) candidate transitions per layer. Edge results use O(C²) memory and the path records use O(K·C). These bounds cover the graph stage, with short-route enumeration measured separately.

**Hop validation and retries.** Coordinates are rounded to five decimal places as in a shared link. Each shortlisted hop gets a new profile with its own sample count and spacing. The planner recalculates all metrics and requires every hop to pass. It caches profiles by endpoint pair and tests each failed hop at all permitted mast heights, keeping terminal heights fixed. If no initially viable candidate survives, the graph search runs again excluding each failed combination of endpoints and height. Up to eight additional searches are allowed. The interface reports when this limit is reached. A failed terrain request triggers a warning. Blocked options are discarded and marginal options are labelled separately.

The graph still screens edges on the original profile, so this procedure can miss routes that only work after resampling. The retry bound limits graph invocations, not elapsed time or elevation requests. Applying a suggestion reuses the profiles used for validation. Resampling the same elevation model tests numerical sensitivity and provides no independent field measurements.

**Search off the A–B line**

Hilltops beside the line are often better than anything on it, but each site off the line needs two new terrain profiles from the elevation service (up to about 8 requests for a long link), and that service rate-limits. So the search is a funnel built to fetch as little as possible, and it is a **heuristic**:

1. The line search above runs first and costs nothing. The off-line search starts only if it did not find a single viable repeater.
2. **Corridor.** A site R is allowed if `|AR| + |RB| ≤ 1.15 · |AB|` (an ellipse with A and B as foci, so it narrows towards the ends) and it is at most 20 % of `|AB|` away from the line.
3. **Coarse grid.** A 20 × 9 grid over that corridor (180 points, two elevation requests) is fetched. A and B are grid nodes.
4. **Pre-score, no network.** Every grid node off the line is scored with rough terrain interpolated bilinearly from the grid, using the same `analyzeLink` and mast ladder.
5. **Finalists.** The best 5 sites, kept at least 8 % of `|AB|` apart, get their *real* terrain fetched with the same loader manual placement uses, one site at a time and best first. Fetching stops as soon as 3 viable sites are confirmed. Only these real profiles decide the verdict and are applied.
6. One off-line repeater is compared with the line results by the usual rule (viable first, fewest repeaters, lowest mast, availability), so a single off-line site can outrank two on the line.

Cost: 2 elevation requests plus roughly 2 to 8 per finalist, so typically 10 to 25 in total and never the hundreds a one-by-one search would need. Computation is `O(cols · rows · n)` and negligible next to the network.

It is **not exact**: a narrow peak between grid nodes can be missed, a site that looks poor on rough terrain is never verified, and two repeaters off the line are not searched. It never reports a site it did not verify on real terrain. The test suite uses a mocked elevation service to check that it finds a gap around walls no on-line site can clear, that it returns the terrain it scored on, and that the request count stays bounded.

The suggest button appears only when the direct link is **blocked** and no repeaters are set. Marginal links do not get it: raising the masts or adjusting the radio comes first.

## Known limits

- Off-line suggestions are limited to **one** repeater, inside a corridor around the line, and found by a heuristic (see above). For two off-line repeaters or a peak outside the corridor, place them by hand.
- When you add repeaters yourself, the tool analyses the route you drew but does not propose a better one.

- No rain fading, atmospheric absorption or foliage model (use *Extra losses* to account for them).
- Bare-earth terrain only; clutter is not modelled.
- Vigants-Barnett is a rough indicator for clear line-of-sight paths. Real availability depends on climate, equipment and interference.
- The DEM resolution (~90 m) can miss narrow ridges and steep cliffs.
- Beyond roughly 100 km, k-factor variation matters more than the defaults assume.

These are the right places to improve the tool; see the roadmap in the README.
