"""Summarize the Pareto benchmark and draw a figure for the manuscript."""
import argparse
import csv
import gzip
import json
import random
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean, median

import matplotlib.pyplot as plt


def paired_interval(cases, draws=5000):
    """Percentile bootstrap, resampling geographic zones within each stratum."""
    strata = defaultdict(lambda: defaultdict(list))
    for block, delta in cases:
        region, zone, _ = block.split('_')
        strata[region][zone].append(delta)
    rng = random.Random(43196)
    means = []
    clusters = [list(zones.values()) for zones in strata.values()]
    for _ in range(draws):
        sample = [delta for zones in clusters
                  for group in rng.choices(zones, k=len(zones)) for delta in group]
        means.append(mean(sample))
    means.sort()
    return [means[int(p * (draws - 1))] for p in (0.025, 0.975)]


def write_explorer(path, baseline, routes):
    names = {'current': 'Actual', 'minimum_repeaters': 'Mín. repetidores',
             'minimum_height': 'Mín. altura', 'minimum_total_m': 'Mín. metros',
             'maximum_margin': 'Máx. margen', 'pareto': 'Pareto'}
    cases = {case: [] for case in baseline}
    for method, name in names.items():
        for row in routes[method]:
            metrics = [row[k] for k in ('repeaters', 'height_m', 'total_m', 'worst_margin_db')]
            cases[row['case']].append([
                name, *[f'{float(v):.3f}'.rstrip('0').rstrip('.') if v else '—' for v in metrics],
                row['availability_pct'] or '—',
                {'good': 'Viable', 'marginal': 'Marginal', 'none': 'Sin ruta'}[row['verdict']],
            ])
    data = json.dumps(cases, ensure_ascii=False).replace('<', '\\u003c')
    path.write_text("""<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Comparador de rutas de repetidores</title>
<style>
body { font: 16px system-ui; color: #172332; background: #f1f5f4; margin: 0; }
main { max-width: 62rem; margin: 3rem auto; padding: 0 1rem; }
h1 { letter-spacing: -.035em; margin-bottom: .6rem; }
select { font: inherit; padding: .35rem; margin-left: .4rem; }
.scroll { overflow: auto; margin-top: 1.25rem; }
table { border-collapse: collapse; width: 100%; min-width: 40rem; background: white; font-variant-numeric: tabular-nums; }
th, td { padding: .65rem .8rem; border-bottom: 1px solid #dbe5e3; text-align: right; }
th { background: #183b3a; color: white; }
th:first-child, td:first-child { text-align: left; }
tbody tr:nth-child(5) { background: #d7eeea; }
</style><main>
<h1>Comparador de rutas de repetidores</h1>
<p>Enlaces directos bloqueados a 5,8 GHz. Las alternativas viables cumplen el criterio de Fresnel y el margen mínimo en cada salto remuestreado.</p>
<label>Enlace <select id="case"></select></label>
<div class="scroll"><table><thead><tr>
<th>Objetivo</th><th>Repetidores</th><th>Altura (m)</th><th>Total (m)</th>
<th>Margen (dB)</th><th>Disponibilidad (%)</th><th>Dictamen</th>
</tr></thead><tbody id="routes"></tbody></table></div></main>
<script id="data" type="application/json">""" + data + """</script>
<script>
const cases = JSON.parse(document.getElementById('data').textContent);
const select = document.getElementById('case');
const body = document.getElementById('routes');
for (const id of Object.keys(cases)) select.add(new Option(id, id));
function render() {
  body.replaceChildren();
  for (const values of cases[select.value]) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
}
select.addEventListener('change', render);
render();
</script></html>""", encoding='utf-8')


def ablation_summary(routes, case_ids, holdout):
    methods = ('post_minimum_repeaters', 'post_minimum_total_m', 'minimum_repeaters', 'minimum_total_m')
    data = [{r['case']: r for r in routes[method]} for method in methods]
    assert all(len(routes[method]) == len(case_ids) and rows.keys() == case_ids
               for method, rows in zip(methods, data)), 'Incomplete ablation'
    viable = [sum(r['verdict'] == 'good' for r in rows.values()) for rows in data]
    paired = [case for case in sorted(case_ids) if all(rows[case]['verdict'] == 'good' for rows in data)]
    result = {'viable': dict(zip(methods, viable)), 'paired_all_four': len(paired),
              'transitions': {}}
    for left, right in ((0, 1), (2, 3), (0, 2), (1, 3)):
        before, after = data[left], data[right]
        name = f'{methods[left]} -> {methods[right]}'
        delta = [(before[case]['block'], int(after[case]['verdict'] == 'good') -
                  int(before[case]['verdict'] == 'good')) for case in sorted(case_ids)]
        result['transitions'][name] = {'gained': sum(d > 0 for _, d in delta), 'lost': sum(d < 0 for _, d in delta),
                                       'mean_delta_viability': mean(d for _, d in delta)}
        if holdout:
            result['transitions'][name]['ci95_delta_viability'] = paired_interval(delta)
    if paired:
        if holdout:
            zones = sorted({r['block'].rsplit('_', 1)[0] for r in data[0].values()})
            result['by_zone'] = {}
            for zone in zones:
                ids = [k for k in sorted(case_ids) if data[0][k]['block'].rsplit('_', 1)[0] == zone]
                common = [k for k in paired if k in ids]
                result['by_zone'][zone] = {
                    'cases': len(ids), 'viable': {method: sum(rows[k]['verdict'] == 'good' for k in ids)
                                                  for method, rows in zip(methods, data)},
                    'paired_all_four': len(common),
                    'objective_during_search_saved_m': mean(float(data[2][k]['total_m']) -
                                                             float(data[3][k]['total_m']) for k in common) if common else None,
                }
        post_count, post_meters, integrated_count, integrated_meters = [
            [float(rows[case]['total_m']) for case in paired] for rows in data
        ]
        result['mean_savings_m'] = {
            'objective_after_search': mean(a - b for a, b in zip(post_count, post_meters)),
            'objective_during_search': mean(a - b for a, b in zip(integrated_count, integrated_meters)),
            'integrated_count_objective': mean(a - b for a, b in zip(post_count, integrated_count)),
            'integrated_meter_objective': mean(a - b for a, b in zip(post_meters, integrated_meters)),
            'interaction': mean((c - d) - (a - b) for a, b, c, d in
                                zip(post_count, post_meters, integrated_count, integrated_meters)),
        }
        if holdout:
            rows = list(zip(post_count, post_meters, integrated_count, integrated_meters))
            blocks = [data[0][case]['block'] for case in paired]
            contrasts = zip(*[(a-b, c-d, a-c, b-d, (c-d)-(a-b)) for a, b, c, d in rows])
            result['ci95_mean_savings_m'] = {
                name: paired_interval(list(zip(blocks, differences)))
                for name, differences in zip(result['mean_savings_m'], contrasts)
            }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv', nargs='+', type=Path)
    parser.add_argument('--figure', type=Path)
    parser.add_argument('--explorer', type=Path)
    parser.add_argument('--ablation-figure', type=Path)
    parser.add_argument('--holdout', action='store_true')
    args = parser.parse_args()
    routes = defaultdict(list)
    for path in args.csv:
        opener = gzip.open if path.suffix == '.gz' else open
        with opener(path, 'rt', encoding='utf-8', newline='') as stream:
            for row in csv.DictReader(stream):
                routes[row['objective']].append(row)

    baseline = {row['case']: row for row in routes['current']}
    assert len(baseline) == len(routes['current']), 'Repeated case IDs'
    summary = {'cases': len(baseline), 'current_viable': sum(r['verdict'] == 'good' for r in baseline.values())}
    pairs_by_objective = {}
    for objective in ('minimum_repeaters', 'minimum_height', 'minimum_total_m', 'maximum_margin'):
        rows = routes[objective]
        assert len(rows) == len(baseline) and {row['case'] for row in rows} == baseline.keys()
        pairs = [(baseline[row['case']], row) for row in rows
                 if row['verdict'] == baseline[row['case']]['verdict'] == 'good']
        pairs_by_objective[objective] = pairs
        counts = Counter((baseline[row['case']]['verdict'] == 'good', row['verdict'] == 'good') for row in rows)
        result = {'viable': counts[True, True] + counts[False, True], 'paired': len(pairs),
                  'gained': counts[False, True], 'lost': counts[True, False]}
        for field in ('repeaters', 'height_m', 'total_m', 'worst_margin_db'):
            differences = [(a['block'], float(b[field]) - float(a[field])) for a, b in pairs]
            values = [delta for _, delta in differences]
            result[field] = {'lower': sum(d < 0 for d in values), 'higher': sum(d > 0 for d in values),
                             'median_delta': median(values), 'mean_delta': mean(values)}
            if args.holdout and objective == 'minimum_total_m' and field in ('total_m', 'worst_margin_db'):
                result[field]['ci95_mean_delta'] = paired_interval(differences)
        summary[objective] = result
    if routes.get('post_minimum_repeaters') or routes.get('post_minimum_total_m'):
        summary['ablation'] = ablation_summary(routes, baseline.keys(), args.holdout)
    if args.holdout:
        pairs = pairs_by_objective['minimum_total_m']
        cases = [(a['block'].rsplit('_', 1)[0], float(a['total_m']) - float(b['total_m'])) for a, b in pairs]
        summary['mean_savings_m_leave_one_zone_out'] = {
            zone: mean(saved for block, saved in cases if block != zone) for zone in sorted({block for block, _ in cases})
        }
        summary['blocks'] = len({row['block'] for row in baseline.values()})
        summary['by_stratum'] = dict(Counter(row['block'].split('_')[0] for row in baseline.values()))
    print(json.dumps(summary, indent=2, ensure_ascii=False))

    if args.ablation_figure:
        zones = summary['ablation']['by_zone']
        names = {'LaLibertad': 'La Libertad', 'MadreDeDios': 'Madre de Dios', 'SanMartin': 'San Martín'}
        ids = [zone.split('_', 1)[1] for zone in zones]
        labels = [names.get(zone, zone) for zone in ids]
        values = [z['objective_during_search_saved_m'] for z in zones.values()]
        fig, ax = plt.subplots(figsize=(7, 4.4), layout='constrained')
        ax.barh(labels, values, color='#187d76')
        ax.set(xlabel='Ahorro medio de mástil al cambiar de objetivo (m)',
               title='Ablación con remuestreo integrado')
        ax.invert_yaxis()
        fig.savefig(args.ablation_figure, dpi=220)
    if args.explorer:
        write_explorer(args.explorer, baseline, routes)
    if args.figure:
        pairs = pairs_by_objective['minimum_total_m']
        reference, selected = max(pairs, key=lambda pair: float(pair[0]['total_m']) - float(pair[1]['total_m']))
        frontier = [row for row in routes['pareto'] if row['case'] == reference['case']]
        fig, (ax, bx) = plt.subplots(1, 2, figsize=(10, 4), layout='constrained')
        points = ax.scatter([float(r['total_m']) for r in frontier], [float(r['worst_margin_db']) for r in frontier],
                            c=[int(r['repeaters']) for r in frontier], cmap='viridis', label='Pareto', alpha=.8)
        ax.scatter(float(reference['total_m']), float(reference['worst_margin_db']),
                   marker='X', color='#ad3c27', s=85, label='Actual')
        ax.scatter(float(selected['total_m']), float(selected['worst_margin_db']),
                   marker='o', facecolors='none', edgecolors='#161e35', s=135, label='Mín. metros')
        ax.set(xlabel='Metros totales de mástil', ylabel='Margen del peor salto (dB)',
               title='Alternativas del enlace con mayor ahorro')
        ax.legend(loc='lower right', fontsize=8)
        fig.colorbar(points, ax=ax, label='Repetidores')
        changes = [float(b['total_m']) - float(a['total_m']) for a, b in pairs]
        frequencies = Counter(changes)
        bx.bar(frequencies.keys(), frequencies.values(), width=4, color='#156e75')
        bx.set(xlabel='Cambio en metros respecto a la ruta actual', ylabel='Enlaces',
               title=f'Comparación pareada (n = {len(pairs)})')
        for axis in (ax, bx):
            axis.grid(axis='y', alpha=.22)
            axis.set_axisbelow(True)
        fig.savefig(args.figure, dpi=220)


if __name__ == '__main__':
    main()
