import { EquipmentPanel } from './components/EquipmentPanel';
import { ElevationDetails } from './components/ElevationDetails';
import { Procedure } from './components/Procedure';
import { PropagationPanel } from './components/PropagationPanel';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlgorithmPanel } from './components/AlgorithmPanel';
import type { AlgorithmId, ComparisonRow } from './core/algorithms';
import { MapView } from './components/MapView';
import { PointField } from './components/PointField';
import { ProfileChart, type HoverPos } from './components/ProfileChart';
import { RadioForm } from './components/RadioForm';
import { RepeaterForm } from './components/RepeaterForm';
import { ResultPanel } from './components/ResultPanel';
import { SuggestionPanel } from './components/SuggestionPanel';
import { distanceKm } from './core/geo';
import { needsOffAxis, suggestOffAxis } from './core/offaxis';
import { MAX_REPEATERS } from './core/repeaters';
import { compareAlgorithms } from './services/repeaterSearch';
import { searchSegment, searchWithAnchors } from './services/designSearch';
import { compareScores, dominatesScore, OBJECTIVES, optimizeFixedSites, routeScore, type Objective } from './core/routeObjectives';
import { analyzeRoute, orderRepeaters } from './core/route';
import type { LatLng, LinkParams, Repeater, RepeaterSuggestion, TerrainSample } from './core/types';
import { LANGUAGES, useI18n, type Lang } from './i18n';
import { ServiceError } from './services/errors';
import { fetchElevations, fetchTerrainProfile } from './services/elevation';
import { decodeState, encodeState, fmtPoint } from './state/urlState';

type Terrain =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; hops: TerrainSample[][]; key: string; flat?: boolean }
  | { status: 'error'; error: unknown };

type Placing = 'a' | 'b' | 'r' | null;

const EXAMPLE = {
  a: { lat: -16.3989, lng: -71.535 },
  b: { lat: -16.402, lng: -71.401 },
};

const MIN_KM = 0.05;
const MIN_SUGGEST_KM = 0.5;
const REPEATER_DEFAULT_HEIGHT_M = 15;

/** 5 decimals (~1 m): what the URL stores, so state, cache keys and reloaded links all agree. */
const round5 = (p: LatLng): LatLng => ({ lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)) });
const hopKey = (p: LatLng, q: LatLng) => `${fmtPoint(p)}>${fmtPoint(q)}`;
const nowKey = () => `${Date.now()}`;

function errorText(t: ReturnType<typeof useI18n>['t'], e: unknown): string {
  if (e instanceof ServiceError) {
    if (e.code === 'rateLimited') return t.errors.rateLimited;
    if (e.code === 'elevationHttp') return t.errors.elevationHttp(e.status ?? 0);
    if (e.code === 'badResponse') return t.errors.badResponse;
  }
  return t.errors.loadFailed;
}

/** Share link without ?lang= so the recipient's own language wins. */
const shareUrl = () => window.location.origin + window.location.pathname + window.location.hash;

function readTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* storage unavailable */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const { t, lang, setLang } = useI18n();
  const initial = useMemo(() => decodeState(window.location.hash), []);
  const [a, setA] = useState<LatLng | null>(initial.a);
  const [b, setB] = useState<LatLng | null>(initial.b);
  const [repeaters, setRepeaters] = useState<Repeater[]>(initial.repeaters);
  const [params, setParams] = useState<LinkParams>(initial.params);
  const [placing, setPlacing] = useState<Placing>(initial.a ? (initial.b ? null : 'b') : 'a');
  const [terrain, setTerrain] = useState<Terrain>({ status: 'idle' });
  const [hover, setHover] = useState<HoverPos | null>(null);
  const [fitKey, setFitKey] = useState('init');
  const [theme, setTheme] = useState<'light' | 'dark'>(readTheme);
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);
  const [suggestions, setSuggestions] = useState<RepeaterSuggestion[] | null>(null);
  const [suggestionKey, setSuggestionKey] = useState('');
  const [objective, setObjective] = useState<Objective>('count');
  const [keepSites, setKeepSites] = useState(false);
  const [lockedHeights, setLockedHeights] = useState<boolean[]>([]);
  const [limitedScope, setLimitedScope] = useState(false);
  const [cancelled,setCancelled]=useState('');
  const [equipment,setEquipment] = useState(false);
  const [undo, setUndo] = useState<{ params?: LinkParams; endpoints: string; repeaters: Repeater[]; locks: boolean[] } | null>(null);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [algorithm, setAlgorithm] = useState<AlgorithmId>('auto');
  const [comparison, setComparison] = useState<ComparisonRow[]>([]);
  const [comparing, setComparing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [searchingOff, setSearchingOff] = useState(false);
  const [offFailed, setOffFailed] = useState(false);
  const searchCtrl = useRef<AbortController | null>(null);
  const [validationNote, setValidationNote] = useState<'limited' | 'failed' | null>(null);
  /** Terrain per hop, keyed by its endpoints. Also seeded when a suggestion is applied. */
  const hopCache = useRef(new Map<string, TerrainSample[]>());
  // Reusing the last complete search avoids rebuilding the A–B graph when
  // only the installed design or the ordering of the suggestions changes.
  const segmentCache = useRef<{
    key: string;
    result: Awaited<ReturnType<typeof searchSegment>>;
  } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* storage unavailable */
    }
  }, [theme]);

  // Keep the URL in sync so any state can be shared or bookmarked.
  useEffect(() => {
    const hash = encodeState({ a, b, repeaters, params });
    window.history.replaceState(null, '', hash ? `#${hash}` : window.location.pathname + window.location.search);
  }, [a, b, repeaters, params]);

  useEffect(() => {
    const restore = () => {
      const saved = decodeState(window.location.hash);
      searchCtrl.current?.abort();
      lastAutomatic.current = JSON.stringify([encodeState(saved), false, [], algorithm]);
      setA(saved.a);
      setB(saved.b);
      setRepeaters(saved.repeaters);
      setParams(saved.params);
      setKeepSites(false);
      setLockedHeights([]);
      setUndo(null);
      setHover(null);
      setPlacing(saved.a ? (saved.b ? null : 'b') : 'a');
      setFitKey(nowKey());
    };
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [algorithm]);

  const nodes = useMemo(() => (a && b ? [a, ...repeaters, b] : []), [a, b, repeaters]);
  /** Changes only when a position changes, not when a mast height does (no refetch for that). */
  const routeKey = nodes.map(fmtPoint).join('>');
  const designKey = encodeState({ a, b, repeaters, params });
  const endpointKey = a && b ? hopKey(a, b) : '';
  const evaluationKey = JSON.stringify([designKey, keepSites, lockedHeights, algorithm]);
  const lastAutomatic = useRef(evaluationKey);
  const previousKey = useRef(evaluationKey);
  const latestEvaluation = useRef(evaluationKey);
  latestEvaluation.current = evaluationKey;
  const latestNodes = useRef(nodes);
  latestNodes.current = nodes;

  // Load terrain for every hop whenever positions change.
  useEffect(() => {
    const pts = latestNodes.current;
    const hopPairs = pts.slice(0, -1).map((p, i) => [p, pts[i + 1]] as const);
    if (hopPairs.length === 0 || hopPairs.some(([p, q]) => distanceKm(p, q) < MIN_KM)) {
      setTerrain({ status: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    setTerrain({ status: 'loading' });
    const load = async ([p, q]: readonly [LatLng, LatLng]) => {
      const key = hopKey(p, q);
      const hit = hopCache.current.get(key);
      if (hit) return hit;
      const samples = await fetchTerrainProfile(p, q, ctrl.signal);
      hopCache.current.set(key, samples);
      return samples;
    };
    const timer = setTimeout(() => {
      Promise.all(hopPairs.map(load))
        .then((hops) => { if (!ctrl.signal.aborted) setTerrain({ status: 'ready', hops, key: routeKey }); })
        .catch((e: Error) => {
          if (!ctrl.signal.aborted && e.name !== 'AbortError') setTerrain({ status: 'error', error: e });
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [routeKey, retry]);

  // Returning to a previous design must restart a search cancelled by an intervening edit.
  useEffect(() => {
    if (previousKey.current !== evaluationKey && lastAutomatic.current === previousKey.current) {
      lastAutomatic.current = '';
    }
    previousKey.current = evaluationKey;
  }, [evaluationKey]);

  // Suggestions describe one specific situation, so any change invalidates them.
  useEffect(() => {
    searchCtrl.current?.abort();
    setComparing(false);
    setComparison([]);
    setCancelled('');
    setSuggesting(false);
    setSuggestions(null);
    setPreviewIdx(null);
    setSearchingOff(false);
    setOffFailed(false);
    setValidationNote(null);
    return () => {
      searchCtrl.current?.abort();
    };
  }, [evaluationKey, retry]);

  const heights = useMemo(() => [params.heightAM, ...repeaters.map((r) => r.heightM), params.heightBM], [params.heightAM, params.heightBM, repeaters]);
  const hopSamples = terrain.status === 'ready' && terrain.key === routeKey && terrain.hops.length === repeaters.length + 1 ? terrain.hops : null;
  const route = useMemo(() => (hopSamples ? analyzeRoute(hopSamples, params, heights) : null), [hopSamples, params, heights]);
  const names = useMemo(() => ['A', ...repeaters.map((_, i) => `R${i + 1}`), 'B'], [repeaters]);

  const patchParams = useCallback((patch: Partial<LinkParams>) => setParams((p) => ({ ...p, ...patch })), []);
  const setReps = (list: Repeater[]) => {
    const ordered = a && b ? orderRepeaters(a, b, list).slice(0, MAX_REPEATERS) : [];
    setLockedHeights(ordered.map(r => !!lockedHeights[repeaters.indexOf(r)]));
    setRepeaters(ordered);
  };

  const handleMapClick = (p: LatLng) => {
    if (placing === 'a') {
      setA(round5(p));
      setPlacing(b ? null : 'b');
      if (b) setFitKey(nowKey());
    } else if (placing === 'b') {
      setB(round5(p));
      setPlacing(null);
      setFitKey(nowKey());
    } else if (placing === 'r' && repeaters.length < MAX_REPEATERS) {
      const added = { ...round5(p), heightM: REPEATER_DEFAULT_HEIGHT_M };
      if (a && b && repeaters.length >= 2) {
        let slot = 0;
        let extra = Infinity;
        for (let i = 0; i < nodes.length - 1; i++) {
          const detour = distanceKm(nodes[i], added) + distanceKm(added, nodes[i + 1]) - distanceKm(nodes[i], nodes[i + 1]);
          if (detour < extra) {
            extra = detour;
            slot = i;
          }
        }
        setReps([...repeaters.slice(0, slot), added, ...repeaters.slice(slot)]);
      } else {
        setReps([...repeaters, added]);
      }
      setPlacing(null);
    }
  };

  const setPoint = (which: 'a' | 'b', p: LatLng) => {
    (which === 'a' ? setA : setB)(round5(p));
    setPlacing(null);
    setFitKey(nowKey());
  };

  /** Repeaters sit between A and B, so removing either end removes them too. */
  const clearPoint = (which: 'a' | 'b') => {
    (which === 'a' ? setA : setB)(null);
    setRepeaters([]);
    setKeepSites(false);
    setLockedHeights([]);
  };

  const swap = () => {
    if (!a || !b) return;
    setA(b);
    setB(a);
    setRepeaters([...repeaters].reverse());
    setLockedHeights(repeaters.map((_, i) => !!lockedHeights[repeaters.length - 1 - i]));
    setParams((p) => ({
      ...p,
      heightAM: p.heightBM,
      heightBM: p.heightAM,
      gainADbi: p.gainBDbi,
      gainBDbi: p.gainADbi,
      cableLossADb: p.cableLossBDb,
      cableLossBDb: p.cableLossADb,
    }));
    setHover(null);
  };

  const canRaiseHop = useMemo(() => {
    if (!route || !hopSamples) return false;
    const index = route.weakestHop;
    const weak = route.hops[index];
    if (!weak.extraHeightReachable || weak.extraHeightNeededM <= 0) return false;
    const raised = [...heights];
    raised[index] += weak.extraHeightNeededM;
    raised[index + 1] += weak.extraHeightNeededM;
    if (raised.some(h => h > 300) || lockedHeights[index - 1] || lockedHeights[index]) return false;
    return analyzeRoute(hopSamples, params, raised, { heightSearch: false }).verdict === 'good';
  }, [route, hopSamples, heights, params, lockedHeights]);

  /** Raise the two masts of one hop. Node k of the route is A (0), a repeater, or B (last). */
  const applyHopHeight = (hop: number, extra: number) => {
    const last = repeaters.length + 1;
    const bump = (node: number) => {
      if (node === 0) setParams((p) => ({ ...p, heightAM: p.heightAM + extra }));
      else if (node === last) setParams((p) => ({ ...p, heightBM: p.heightBM + extra }));
      else setRepeaters((rs) => rs.map((r, i) => (i === node - 1 ? { ...r, heightM: r.heightM + extra } : r)));
    };
    bump(hop);
    bump(hop + 1);
  };

  /** Drop any running search and ignore whatever it still returns. */
  const cancelSearch = () => {
    lastAutomatic.current = evaluationKey;
    setSuggesting(false);
    setComparing(false);
    searchCtrl.current?.abort();
    setSearchingOff(false);
  };

  const realTerrain = terrain.status === 'ready' && !terrain.flat;
  const canSuggest = !!route && !!a && !!b && realTerrain && distanceKm(a, b) >= MIN_SUGGEST_KM;
  const loadDirect = async (from: LatLng, to: LatLng, signal: AbortSignal) => {
    const key = hopKey(from, to);
    const cached = hopCache.current.get(key);
    if (cached) return cached;
    signal.throwIfAborted();
    const samples = await fetchTerrainProfile(from, to, signal);
    signal.throwIfAborted();
    hopCache.current.set(key, samples);
    return samples;
  };

  const compare = async () => {
    if (!canSuggest || !a || !b || comparing || suggesting || searchingOff) return;
    cancelSearch();
    lastAutomatic.current = evaluationKey;
    const ctrl = new AbortController();
    searchCtrl.current = ctrl;
    const current = () => !ctrl.signal.aborted && latestEvaluation.current === evaluationKey;
    setComparing(true);
    setComparison([]);
    setSuggestions(null);
    setPreviewIdx(null);
    setValidationNote(null);
    try {
      const samples = await loadDirect(a, b, ctrl.signal);
      await compareAlgorithms(samples, params, ctrl.signal, row => {
        if (current()) setComparison(rows => [...rows, row]);
      });
    } catch {
      if (current()) setValidationNote('failed');
    } finally {
      if (current()) setComparing(false);
    }
  };

  const suggest = async () => {
    if (!canSuggest || !hopSamples || !a || !b || suggesting || comparing) return;
    cancelSearch();
    lastAutomatic.current = evaluationKey;
    setPreviewIdx(null);
    setOffFailed(false);
    setValidationNote(null);
    setLimitedScope(false);
    setCancelled('');
    setSuggesting(true);
    setSuggestionKey(evaluationKey);
    setSuggestions(null);
    const ctrl = new AbortController();
    searchCtrl.current = ctrl;
    const current = () => !ctrl.signal.aborted && latestEvaluation.current === evaluationKey;
    const candidates: RepeaterSuggestion[] = [];
    try {
      candidates.push(...optimizeFixedSites(repeaters, hopSamples, params, lockedHeights));
      if (!keepSites || !repeaters.length) {
        const anchors = repeaters.filter((_, i) => lockedHeights[i]);
        const key = JSON.stringify([endpointKey, params, anchors, algorithm]);
        let result = segmentCache.current?.key === key ? segmentCache.current.result : null;
        if (!result) {
          result = anchors.length
            ? await searchWithAnchors(a, b, anchors, params, algorithm, loadDirect, ctrl.signal)
            : await searchSegment(await loadDirect(a, b, ctrl.signal), params, algorithm, ctrl.signal);
          if (!current()) return;
          if (algorithm === 'auto' && !result.fallback && !result.limited) segmentCache.current = { key, result };
        }
        candidates.push(...result.candidates);
        setLimitedScope(result.fallback);
        if (result.limited) setValidationNote('limited');
        if (anchors.length) return;
        setSuggestions([...candidates]);
        if (algorithm === 'auto' && !candidates.some(s => s.repeaters.length === 0) && needsOffAxis(candidates)) {
          setSearchingOff(true);
          try {
            const lateral = await suggestOffAxis(a, b, params, { elevations: fetchElevations, profile: fetchTerrainProfile }, {}, ctrl.signal);
            if (current()) candidates.push(...lateral.suggestions);
          } catch {
            if (current()) setOffFailed(true);
          }
        }
      }
    } catch {
      if (current()) setValidationNote('failed');
    } finally {
      if (current()) {
        setSuggesting(false);
        setSearchingOff(false);
        setSuggestions([...candidates]);
      }
    }
  };

  const latestSuggest = useRef(suggest);
  latestSuggest.current = suggest;
  useEffect(() => {
    if (!canSuggest || lastAutomatic.current === evaluationKey) return;
    const timer = setTimeout(() => {
      if (lastAutomatic.current !== evaluationKey) void latestSuggest.current();
    }, 400);
    return () => clearTimeout(timer);
  }, [canSuggest, evaluationKey, objective]);

  const ranked = useMemo(() => {
    if (!suggestions || !route || suggestionKey !== evaluationKey) return null;
    const compare = (x: RepeaterSuggestion, y: RepeaterSuggestion) =>
      Number(y.verdict === 'good') - Number(x.verdict === 'good')
      || compareScores(routeScore(x.repeaters, x.minFadeMarginDb), routeScore(y.repeaters, y.minFadeMarginDb), objective);
    const score = routeScore(repeaters, route.minFadeMarginDb);
    const unique = new Map<string, RepeaterSuggestion>();
    for (const candidate of [...suggestions].sort(compare)) {
      const candidateScore = routeScore(candidate.repeaters, candidate.minFadeMarginDb);
      if (route.verdict === 'good' && (candidate.verdict !== 'good' || (objective === 'pareto'
        ? dominatesScore(score, candidateScore) || compareScores(score, candidateScore, 'count') === 0
        : compareScores(candidateScore, score, objective) >= 0))) continue;
      const key = candidate.repeaters.map(r => `${fmtPoint(r)},${r.heightM}`).join('>');
      if (!unique.has(key)) unique.set(key, candidate);
    }
    const all = [...unique.values()];
    const viable = all.filter(r => r.verdict === 'good');
    if (objective !== 'pareto' || !viable.length) return all.slice(0, 12);
    return viable.filter(r => !viable.some(q =>
      dominatesScore(routeScore(q.repeaters, q.minFadeMarginDb), routeScore(r.repeaters, r.minFadeMarginDb))));
  }, [suggestions, suggestionKey, evaluationKey, route, repeaters, objective]);

  const replaceDesign = (reps: Repeater[], locks: boolean[], nextParams = params) => {
    cancelSearch();
    lastAutomatic.current = JSON.stringify([encodeState({ a, b, repeaters: reps, params: nextParams }), keepSites && reps.length > 0, locks, algorithm]);
    if (!reps.length) setKeepSites(false);
    setParams(nextParams);
    setLockedHeights(locks);
    setRepeaters(reps);
    setSuggestions(null);
    setPreviewIdx(null);
    setFitKey(nowKey());
  };

  const applySuggestion = (s: RepeaterSuggestion) => {
    if (!a || !b || latestEvaluation.current !== evaluationKey || !ranked?.includes(s) || s.verdict !== 'good') return;
    const reps = s.repeaters.map(r => ({ ...round5(r), heightM: r.heightM }));
    const pts = [a, ...reps, b];
    s.hopTerrain?.forEach((samples, k) => hopCache.current.set(hopKey(pts[k], pts[k + 1]), samples));
    setUndo({ endpoints: endpointKey, repeaters, locks: lockedHeights });
    const anchors = repeaters.filter((_, i) => lockedHeights[i]);
    replaceDesign(reps, reps.map(r => anchors.some(site => fmtPoint(site) === fmtPoint(r) && site.heightM === r.heightM)));
  };

  const flatFallback = () => {
    if (nodes.length < 2) return;
    const hops: TerrainSample[][] = nodes.slice(0, -1).map((p, i) => {
      const q = nodes[i + 1];
      const total = distanceKm(p, q);
      const n = 60;
      return Array.from({ length: n }, (_, k) => {
        const f = k / (n - 1);
        return { d: total * f, h: 0, lat: p.lat + (q.lat - p.lat) * f, lng: p.lng + (q.lng - p.lng) * f };
      });
    });
    setTerrain({ status: 'ready', hops, key: routeKey, flat: true });
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t.app.copyPrompt, shareUrl());
    }
  };

  const hoverPoint = hopSamples && hover && hopSamples[hover.hop]?.[hover.i] ? hopSamples[hover.hop][hover.i] : null;
  const candidate = ranked && previewIdx !== null ? ranked[previewIdx] : undefined;
  const preview = candidate?.repeaters ?? null;
  const previewRoute = useMemo(() => candidate?.hopTerrain ? analyzeRoute(candidate.hopTerrain, params,
    [params.heightAM, ...candidate.repeaters.map(r => r.heightM), params.heightBM]) : null, [candidate, params]);

  const optText={
    es:['Repetidores','Equipos','Análisis completado','Opciones encontradas','Sin mejoras','Modifica el diseño o las restricciones para volver a calcular.','Cambios aplicados','Resultados disponibles','Cancelar búsqueda','Búsqueda cancelada','Sin opciones viables'],
    en:['Repeaters','Equipment','Analysis complete','Options found','No improvements','Change the design or constraints to recalculate.','Changes applied','View results','Cancel search','Search cancelled','No viable options'],
    pt:['Repetidores','Equipamentos','Análise concluída','Opções encontradas','Sem melhorias','Altere o projeto ou as restrições para recalcular.','Alterações aplicadas','Ver resultados','Cancelar busca','Busca cancelada','Sem opções viáveis']
  }[lang];
  const done=ranked!==null && !suggesting && !offFailed && validationNote!=='failed';
  const [active,setActive]=useState(0);
  const sidebar=useRef<HTMLElement>(null);
  const modules={es:['Enlace','Radio','Modelos','Optimizar'],en:['Link','Radio','Models','Optimize'],pt:['Enlace','Rádio','Modelos','Otimizar']}[lang];
  const noSearch={es:'Selecciona dos sitios con terreno real y suficiente distancia para buscar repetidores.',en:'Select two sites with real terrain and enough separation to search for repeaters.',pt:'Selecione dois locais com terreno real e distância suficiente para buscar repetidores.'}[lang];
  function openModule(index:number){
    setActive(index);
    setPreviewIdx(null);
    if(sidebar.current) sidebar.current.scrollTop=0;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="currentColor" />
            <circle cx="8" cy="22" r="3" fill="#fff" />
            <circle cx="24" cy="10" r="3" fill="#fff" />
            <path d="M8 22Q16 6 24 10" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeDasharray="1 4" />
          </svg>
          <h1>{t.app.title}</h1>
        </div>
        <div className="top-actions">
          <select className="lang-select" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label={t.app.language}>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>
                {l.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-small" onClick={share} disabled={!a && !b} aria-label={copied ? t.app.copied : t.app.share}>
            <span aria-hidden="true">{copied ? '✓' : '↗'}</span>
            <span className="lbl">{copied ? t.app.copied : t.app.share}</span>
          </button>
          <button type="button" className="btn btn-small" onClick={() => window.print()} disabled={!route} aria-label={t.app.print}>
            <span aria-hidden="true">⎙</span>
            <span className="lbl">{t.app.print}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((v) => (v === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? t.app.themeToLight : t.app.themeToDark}
            title={t.app.themeToggle}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </div>
      </header>

      <aside ref={sidebar} className="sidebar" aria-label={t.app.settings}>
        <nav className="modules" aria-label={t.app.settings}>
          {modules.map((label,i)=><button type="button" key={i} aria-pressed={active===i}
            onClick={()=>openModule(i)}>{label}</button>)}
        </nav>
        {terrain.status === 'loading' && (
          <div className="card status" role="status">
            <span className="spinner" aria-hidden="true" /> {t.app.loadingTerrain}
          </div>
        )}

        {terrain.status === 'error' && (
          <div className="card status status-error" role="alert">
            <p>{errorText(t, terrain.error)}</p>
            <div className="row">
              <button type="button" className="btn btn-small" onClick={() => setRetry((n) => n + 1)}>
                {t.app.retry}
              </button>
              <button type="button" className="btn btn-small" onClick={flatFallback}>
                {t.app.flatGround}
              </button>
            </div>
          </div>
        )}

        {terrain.status === 'ready' && terrain.flat && (
          <p className="banner" role="note">
            {t.app.flatBanner}
          </p>
        )}

        <div className="module-content overview" hidden={active!==0}>
        {route && <ResultPanel route={route} names={names} onApplyHeight={canRaiseHop ? applyHopHeight : undefined} showResults={done} reoptimizing={repeaters.length > 0 || route.verdict !== 'blocked'} onSuggest={canSuggest && !comparing ? () => { setEquipment(false); openModule(3); if (!done) void suggest(); } : undefined} suggesting={suggesting} />}

        {route && hopSamples && <ElevationDetails key={routeKey} route={route} hops={hopSamples} names={names} flat={!realTerrain} />}
        {route && <Procedure params={params} names={names} route={route} />}
        {!a && !b && (
          <div className="card empty">
            <h2>{t.empty.title}</h2>
            <p>{t.empty.body}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setA(EXAMPLE.a);
                setB(EXAMPLE.b);
                setPlacing(null);
                setFitKey(nowKey());
              }}
            >
              {t.empty.example}
            </button>
          </div>
        )}

        <section className="card" aria-labelledby="sites-title">
          <div className="card-head">
            <h2 id="sites-title" className="card-title">
              {t.sites.title}
            </h2>
            {a && b && (
              <button type="button" className="btn btn-small" onClick={swap}>
                {t.sites.swap}
              </button>
            )}
          </div>
          <PointField name="A" point={a} placing={placing === 'a'} onPlace={() => setPlacing(placing === 'a' ? null : 'a')} onSet={(p) => setPoint('a', p)} onClear={() => clearPoint('a')} />
          <PointField name="B" point={b} placing={placing === 'b'} onPlace={() => setPlacing(placing === 'b' ? null : 'b')} onSet={(p) => setPoint('b', p)} onClear={() => clearPoint('b')} />
          <RepeaterForm
            repeaters={repeaters}
            enabled={!!a && !!b}
            placing={placing === 'r'}
            onAdd={() => setPlacing(placing === 'r' ? null : 'r')}
            onHeight={(i, h) => setRepeaters((rs) => rs.map((r, k) => (k === i ? { ...r, heightM: h } : r)))}
            onRemove={i => {
              if (repeaters.length === 1) setKeepSites(false);
              setRepeaters(rs => rs.filter((_, k) => k !== i));
              setLockedHeights(ls => ls.filter((_, k) => k !== i));
            }}
          />
        </section>

        <p className="footnote">{t.app.footnote}</p>
        </div>
        {active!==0 && route && <button className="module-summary" onClick={()=>openModule(0)}>
          <strong>{t.result[route.verdict]}</strong> · {route.totalKm.toFixed(2)} km · {route.minFadeMarginDb.toFixed(1)} dB
        </button>}
        <div className="module-content" hidden={active!==1}>
        <RadioForm params={params} onChange={patchParams} />

        </div>
        <div className="module-content" hidden={active!==2}>
        <PropagationPanel params={params} onChange={patchParams} route={route} design={designKey}
          ends={canSuggest && a && b ? [a,b] : null} load={loadDirect} />
        </div>
        <div className="module-content" hidden={active!==3}>
        {!canSuggest && <p className="card">{noSearch}</p>}
        {canSuggest && <div className="opt-mode">
          {[false,true].map((mode,i)=><button type="button" key={i} aria-pressed={equipment===mode} onClick={()=>{setEquipment(mode); setPreviewIdx(null);}}>{optText[i]}</button>)}
        </div>}
        {undo?.endpoints===endpointKey && <div className="opt-feedback">
          <strong>{optText[6]}</strong>
          <button type="button" className="btn btn-small" onClick={()=>{
            replaceDesign(undo.repeaters,undo.locks,undo.params);
            setUndo(null);
          }}>{t.suggest.undo}</button>
        </div>}
        {canSuggest && equipment && route && hopSamples &&
          <EquipmentPanel key={evaluationKey} params={params} route={route} hops={hopSamples}
            masts={repeaters.map(r=>r.heightM)} locks={lockedHeights}
            apply={(next,heights)=>{
              setUndo({endpoints:endpointKey,repeaters,locks:lockedHeights,params});
              replaceDesign(repeaters.map((r,i)=>({...r,heightM:heights[i]})),lockedHeights,next);
              if(sidebar.current) sidebar.current.scrollTop=0;
            }}/>}
        <div className="module-content" hidden={equipment}>
        {canSuggest && <div role="status" aria-live="polite">
          {suggesting ? <div className="opt-feedback"><span className="spinner" aria-hidden="true"/>{searchingOff?t.suggest.searchingOff:t.suggest.searching}
            <button className="btn btn-small" onClick={()=>{cancelSearch();setSuggestions(null);setPreviewIdx(null);setCancelled(evaluationKey)}}>{optText[8]}</button></div>
          : ranked ? <div className="opt-feedback">
            <strong>{validationNote==='failed'?t.suggest.failed:offFailed?t.suggest.offFailed:!ranked.length?(route?.verdict==='good'?optText[4]:optText[10]):!ranked.some(item=>item.verdict==='good')?optText[10]:optText[2]}</strong>
            <span>{optText[3]} · {ranked.length}</span>
            {done && !ranked.length && <span>{optText[5]}</span>}
          </div>:cancelled===evaluationKey?<p>{optText[9]}</p>:null}
        </div>}
        {canSuggest && !done && !suggesting && <button type="button" className="btn btn-primary btn-block" disabled={comparing} onClick={suggest}>
          {repeaters.length || route?.verdict !== 'blocked' ? t.suggest.reoptimize : t.suggest.button}
        </button>}
        {canSuggest && (
          <section className="card reoptimization">
            <label className="reoptimization-objective">{t.suggest.objective} <select value={objective} onChange={e => {
              if ((!ranked || validationNote === 'failed') && !suggesting) {
                if (comparing) cancelSearch();
                lastAutomatic.current = '';
              }
              setObjective(e.target.value as Objective);
              setPreviewIdx(null);
            }}>
              {OBJECTIVES.map(id => <option key={id} value={id}>{t.suggest.objectives[id]}</option>)}
            </select></label>
            {repeaters.length > 0 && (
              <div className="reoptimization-locks">
                <label><input type="checkbox" checked={keepSites}
                  onChange={e => setKeepSites(e.target.checked)} /> {t.suggest.keepSites}</label>
                {repeaters.map((_, i) => (
                  <label key={i}><input type="checkbox" checked={!!lockedHeights[i]} onChange={e => {
                    const next = repeaters.map((__, k) => k === i ? e.target.checked : !!lockedHeights[k]);
                    setLockedHeights(next);
                  }} /> {t.suggest.lockHeight(i + 1)} </label>
                ))}
              </div>
            )}
            {validationNote === 'failed' && !ranked && <p role="status">{t.suggest.failed}</p>}
          </section>
        )}

        {ranked && !suggesting && (
          <SuggestionPanel
            suggestions={ranked}
            limitedScope={limitedScope}
            reoptimizing={repeaters.length > 0 || route?.verdict !== 'blocked'}
            current={route ? { repeaters, margin: route.minFadeMarginDb, availability: route.availabilityPct } : undefined}
            searchingOff={searchingOff}
            offFailed={offFailed}
            validationNote={validationNote}
            onApply={item => { applySuggestion(item); openModule(0); }}
            onPreview={setPreviewIdx}
            onClose={() => {
              lastAutomatic.current = evaluationKey;
              cancelSearch();
              setSuggestions(null);
              setPreviewIdx(null);
            }}
          />
        )}

        {canSuggest && (
          <AlgorithmPanel
            value={algorithm}
            fixedSites={keepSites}
            onChange={id => {
              setAlgorithm(id);
              setSuggestions(null);
              setPreviewIdx(null);
            }}
            onCompare={compare}
            onCancel={cancelSearch}
            busy={suggesting || searchingOff || comparing}
            comparing={comparing}
            rows={comparison}
          />
        )}

        </div>
        </div>
      </aside>

      <main className="stage">
        <MapView
          a={a}
          b={b}
          repeaters={repeaters}
          hopVerdicts={route ? route.hops.map((h) => h.verdict) : null}
          preview={preview}
          hover={hoverPoint}
          placing={placing}
          fitKey={fitKey}
          dark={theme === 'dark'}
          onMapClick={handleMapClick}
          onDrag={(which, p) => setPoint(which, p)}
          onRepeaterDrag={(i, p) => {
            if (!a || !b) return;
            const moved = repeaters.map((r, k) => k === i ? { ...r, ...round5(p) } : r);
            const ordered = orderRepeaters(a, b, moved);
            setLockedHeights(ordered.map(r => !!lockedHeights[moved.indexOf(r)]));
            setRepeaters(ordered);
          }}
        />
        <section className="profile card" aria-label={t.app.profileLabel}>
          {route && hopSamples ? (
            previewRoute && candidate?.hopTerrain ? (
              <ProfileChart route={previewRoute} hopSamples={candidate.hopTerrain}
                names={['A', ...candidate.repeaters.map((_, i) => `R${i + 1}`), 'B']}
                heights={[params.heightAM, ...candidate.repeaters.map(r => r.heightM), params.heightBM]}
                hover={null} onHover={() => {}} />
            ) : <ProfileChart route={route} hopSamples={hopSamples} names={names} heights={heights} hover={hover} onHover={setHover} />
          ) : (
            <div className="profile-empty">
              <p>{a && b ? t.app.profileWaiting : t.app.profileSetSites}</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
