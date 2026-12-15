"""Combine multifrequency shards and report paired coverage and redesign outcomes."""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
from statistics import mean


def metres(repeaters):
    return sum(r['heightM'] for r in repeaters)


def analyze(cases):
    bands = (2437, 5800, 11000)
    common = [c for c in cases if all(d['nominal'] == 'blocked' for d in c['designs'])]
    coverage = {}
    for i, band in enumerate(bands):
        designs = [c['designs'][i] for c in cases]
        coverage[band] = {
            'direct': dict(Counter(d['direct'] for d in designs)),
            'nominal_blocked': sum(d['nominal'] == 'blocked' for d in designs),
            'viable': sum(d['repeaters'] is not None for d in designs),
            'viable_common_blocked': sum(c['designs'][i]['repeaters'] is not None for c in common),
        }
    changes = {}
    for i, origin in enumerate(bands):
        for j, destination in enumerate(bands):
            if i == j:
                continue
            records = []
            for case in cases:
                fits = [t for t in case['transitions'] if t['from'] == origin and t['to'] == destination]
                if fits:
                    records.append((case['designs'][i], case['designs'][j], fits[0]))
            lost = [t for t in records if t[2]['verdict'] != 'good']
            savings = [metres(a['repeaters']) - metres(b['repeaters']) for a, b, t in records
                       if t['verdict'] == 'good' and b['repeaters'] is not None]
            changes[f'{origin}->{destination}'] = {
                'with_origin_design': len(records), 'without_origin_design': len(cases) - len(records),
                'lost_viability': len(lost), 'recovered_fixed': sum(t['fixed'] is not None for _, _, t in lost),
                'recovered_global': sum(b['repeaters'] is not None for _, b, _ in lost),
                'recovered_either': sum(t['fixed'] is not None or b['repeaters'] is not None for _, b, t in lost),
                'additional_recovery_global': sum(t['fixed'] is None and b['repeaters'] is not None for _, b, t in lost),
                'viable_saves_metres_at_fixed_sites': sum(
                    t['verdict'] == 'good' and t['fixed'] is not None and sum(t['fixed']) < metres(a['repeaters'])
                    for a, _, t in records),
                'viable_saves_metres': sum(v > 0 for v in savings),
                'mean_savings_m_when_viable_and_global_exists': mean(savings) if savings else None,
            }
    return {'cases': len(cases), 'blocked_all_bands': len(common), 'coverage': coverage, 'transitions': changes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('parts', nargs='+', type=Path)
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--figure', type=Path)
    args = parser.parse_args()
    cases = sorted([c for part in args.parts for c in json.loads(part.read_text(encoding='utf-8'))], key=lambda c: c['id'])
    assert len(cases) == 1296 == len({c['id'] for c in cases})
    results = analyze(cases)
    assert results['coverage'][5800]['nominal_blocked'] == 1141
    results['by_region'] = {region: analyze([c for c in cases if c['block'].split('_')[0] == region])
                            for region in ('costa', 'sierra', 'selva')}
    if args.archive:
        args.archive.write_bytes(gzip.compress(json.dumps(cases, separators=(',', ':')).encode(), mtime=0))
    if args.figure:
        import matplotlib.pyplot as plt
        names = {2437: '2,437', 5800: '5,800', 11000: '11,000'}
        labels, fixed, redesigned, unresolved = [], [], [], []
        for change, counts in results['transitions'].items():
            source, target = map(int, change.split('->'))
            labels.append(f'{names[source]} → {names[target]}')
            fixed.append(counts['recovered_fixed'])
            redesigned.append(counts['additional_recovery_global'])
            unresolved.append(counts['lost_viability'] - counts['recovered_either'])
        fig, ax = plt.subplots(figsize=(8, 4.2), layout='constrained')
        ax.barh(labels, fixed, label='Ajuste de alturas', color='#187d76')
        ax.barh(labels, redesigned, left=fixed, label='Rediseño', color='#4976a2')
        ax.barh(labels, unresolved, left=[a+b for a,b in zip(fixed, redesigned)],
                label='Sin recuperación', color='#bb6558')
        ax.set(xlabel='Trayectos que pierden viabilidad', ylabel='Frecuencia de origen y destino (GHz)')
        ax.legend()
        ax.invert_yaxis()
        fig.savefig(args.figure, dpi=220)
    print(json.dumps(results, indent=2))


if __name__ == '__main__':
    main()
