# ¿Cuánto cuesta descartar un buen sitio para un repetidor?

[Estado del proyecto y pasos para retomar el trabajo](ESTADO.md)

**Propuesta de artículo de ingeniería computacional**

*Selección de repetidores para radioenlaces de 5,8 GHz en los Andes peruanos mediante poda por factibilidad y verificación del perfil de cada salto*

**Pregunta principal.** En un conjunto fijo de sitios candidatos, ¿cuántos perfiles de terreno se pueden evitar sin cambiar la mejor ruta viable y cuánto se pierde al reducir el conjunto de sitios de antemano?

**Pregunta secundaria.** ¿Conserva la ruta seleccionada su viabilidad cuando se vuelve a muestrear cada salto? Esto importa porque una búsqueda exacta también puede elegir una ruta frágil.

Interpreto «más antenas» como más **sitios candidatos y repetidores activos** entre A y B. Escoger modelos comerciales de antenas sería otra investigación. Requeriría un catálogo con coste, ganancia, patrón, radio compatible y sensibilidad para una tasa objetivo. En esa variante compararía el coste mínimo de una ruta para una capacidad exigida, con las restricciones de potencia aplicables. El código actual usa los mismos parámetros de radio para todos los saltos.

## 1. Qué hace el proyecto y dónde está la pregunta

El núcleo de la revisión corresponde a `0bc83fd`. El programa ya resuelve una parte importante del problema.

- [analysis.ts](../src/core/analysis.ts) y [rf.ts](../src/core/rf.ts) implementan espacio libre, curvatura con radio efectivo, Fresnel, difracción por un obstáculo dominante, balance de enlace y disponibilidad aproximada de Vigants–Barnett. La etiqueta viable exige despejar el 60 % de la primera zona de Fresnel y un margen de al menos 15 dB. Son criterios de diseño del programa. Un rayo directo obstruido se clasifica como bloqueado aunque el nivel calculado por difracción supere la sensibilidad.
- [repeaters.ts](../src/core/repeaters.ts) prioriza menos repetidores, luego menor altura común de mástil, mayor disponibilidad estimada y mayor margen del peor salto. Prueba 10, 15, 20, 30 y 45 m. Para un repetidor recorre las posiciones válidas. Para dos, si hay más de 90, conserva una submuestra regular y algunos máximos locales. Puede descartar sitios buenos antes de evaluar sus enlaces.
- [offaxis.ts](../src/core/offaxis.ts) usa una malla de 20 × 9 y verifica hasta cinco finalistas para un solo repetidor lateral. [App.tsx](../src/App.tsx) omite esa búsqueda si ya hay un repetidor viable en línea. Esto puede ocultar otro de menor altura. El piloto aísla la etapa en línea, por lo que sus resultados no describen la recomendación final combinada.
- [elevation.ts](../src/services/elevation.ts) elige de 30 a 400 muestras por trayecto. Al sugerir sitios en línea se recorta el perfil A–B. Al crear un salto nuevo se recalculan sus muestras. Las posiciones pueden cambiar incluso con idéntica cartografía.

**Antecedentes que acotan la novedad.** [Zyxt, ACM COMPASS 2018](https://doi.org/10.1145/3209811.3209874) ya emplea grafos de visibilidad para redes rurales. [Brown et al.](https://doi.org/10.1145/3517382) estudian obstáculos, alturas y despeje de Fresnel en enlaces de microondas. [Dellin y Srinivasa](https://publications.ri.cmu.edu/storage/publications/pub_files/2016/3/paper-lazysp.pdf) formalizan la evaluación diferida de aristas costosas. Hay antecedentes incluso para la [optimización de torres y costes en redes rurales](https://users.cs.duke.edu/~debmalya/papers/infocom08-topology.pdf). La contribución que conviene investigar es una regla de descarte demostrable para este modelo de radio, su extensión a más saltos y una evaluación reproducible de la calidad de las decisiones. Hace falta ampliar la revisión bibliográfica antes de reivindicar novedad.

## 2. Piloto reproducible en Arequipa

Se generaron 64 trayectos de unos 18 km sobre una tesela real de Copernicus GLO-90. Se usaron 16 centros de una cuadrícula y cuatro orientaciones por centro, con 150 muestras por trayecto, separación mínima de 250 m entre sitios y parámetros predeterminados a 5,8 GHz. Las ubicaciones son experimentales. No se comprobó acceso, energía, propiedad ni presencia de torres.

| Etapa | Trayectos | Interpretación |
|---|---:|---|
| Directos | 64 | 5 viables, 1 marginal y 58 bloqueados |
| Un repetidor en línea | 58 | 13 se resuelven con un sitio |
| Dos repetidores en línea | 45 | 20 admiten solución viable y 25 carecen de ella dentro del conjunto evaluado |
| Comparación sobre los 20 viables | 20 | 12 empatan en puntuación, 3 difieren en el desempate y 5 necesitan más altura con el límite de candidatos |

En estos 45 casos, ambos métodos coinciden sobre la **existencia** de una ruta viable. Si solo se midiera la tasa de éxito, se perdería el efecto sobre la altura. La tabla muestra los cinco casos donde cambió la altura **por mástil**. Pueden cambiar también las ubicaciones.

| Caso | Límite de 90 | Todos los sitios | Al remuestrear la mejor ruta exhaustiva |
|---|---:|---:|---|
| 3 | 45 m | 30 m | Marginal |
| 4 | 30 m | 20 m | Viable |
| 31 | 30 m | 10 m | Viable |
| 41 | 30 m | 15 m | Viable |
| 46 | 30 m | 15 m | Viable |

**Prueba de descarte.** Para una pareja ordenada de sitios i, j y una altura común h, una ruta viable exige que A→i, i→j y j→B sean viables. Si A→i o j→B falla, calcular i→j no puede salvar esa pareja a esa altura. La búsqueda de un repetidor ya evalúa los saltos exteriores y el programa guarda sus resultados. Se pueden reutilizar sin reducir la lista de candidatos. Esta regla conserva las rutas viables, pero se necesita otra pasada o un criterio más permisivo si se desean además las mejores alternativas marginales.

El [prototipo](../scripts/pilot-repeaters.ts) coincidió con el resultado exhaustivo en los 45 casos, incluida la ausencia de solución. Se comparó la altura, disponibilidad y margen de la primera opción viable. No se exigieron coordenadas idénticas ante empates. Se evaluaron **28 037 de 1 761 936** combinaciones de salto central y altura, una reducción agregada del **98,41 % frente a la enumeración sin límite**. Es un conteo de evaluaciones centrales. No mide aceleración de la aplicación, ahorro de memoria ni peticiones web. La referencia y el prototipo usan el mismo analizador de radio.

**Sensibilidad al muestreo.** Al generar otra vez el perfil de cada salto de las 20 mejores rutas exhaustivas, 16 continuaron viables, 3 pasaron a marginales y 1 a bloqueada. Con el límite de 90 quedaron 15 viables. Se mantuvieron fijos los sitios y las alturas, sin reoptimizar. Ambas evaluaciones usan la misma superficie. No hay una verdad de campo para decidir cuál es correcta. Conviene comprobar el perfil individual antes de ofrecer una ruta y seguir con otras candidatas si falla.

**Reproducción.** Desde la raíz, con las dependencias instaladas según el archivo de bloqueo, en PowerShell se puede ejecutar lo siguiente. Se probó con Node 26.13.0 y Rolldown 1.2.19. Se usa el directorio temporal de Vite para evitar cambios en la aplicación.

```powershell
New-Item -ItemType Directory -Force node_modules/.vite | Out-Null
node_modules\.bin\rolldown.cmd scripts/pilot-repeaters.ts -p node -f esm -o node_modules/.vite/pilot-repeaters.mjs
node node_modules/.vite/pilot-repeaters.mjs | Set-Content -Encoding ascii node_modules/.vite/results.csv
Compare-Object (Get-Content docs/pilot-arequipa.csv) (Get-Content node_modules/.vite/results.csv)
```

[CSV de los 64 casos](pilot-arequipa.csv). Las columnas `cap90_m` y `full_m` registran alturas comunes de soluciones viables. Un vacío indica ausencia de resultado o etapa omitida. `middle_full` y `middle_screened` cuentan evaluaciones por altura hasta la primera capa viable o el fin de la lista. `outcome` distingue empates, cambios de desempate, mástiles más altos, omisiones y ausencia de solución. Las dos últimas columnas muestran el dictamen tras remuestrear. La tesela es `public/dem/S17_W072.bin.gz`, objeto Git `94a77afbc77a256bbb3aaa1f85dd2d499c3d2e73`.

## Primer experimento de tiempos con el buscador del proyecto

**Hipótesis.** Reutilizar los saltos exteriores calculados durante la búsqueda de un repetidor reduce el tiempo de búsqueda sin alterar la lista ordenada de sugerencias exhaustivas para dos repetidores en línea. El resultado primario es la razón de tiempos por trayecto entre enumeración completa y búsqueda con descarte. La comparación con el límite actual de 90 candidatos indica la utilidad práctica para el planner.

El piloto de la sección 2 solo consideraba rutas viables. En esta segunda prueba se exige igualdad exacta de toda la salida, con hasta tres sugerencias, sus sitios, alturas, métricas y orden. Si aún no hay una alternativa marginal guardada, se conservan también los extremos marginales. Descartarlos podría eliminar la mejor alternativa cuando ninguna ruta cumple todos los umbrales. En cuanto hay una alternativa marginal de una etapa anterior, solo una ruta viable puede desplazarla. Nunca se necesita un extremo bloqueado. El filtrado conserva el orden de los sitios y la separación mínima entre ellos.

Para repetir la prueba con las dependencias instaladas, ejecutar `npm run bench:repeaters`. El [script](../scripts/bench-repeaters.ts) lee los 45 casos marcados como `pair` en el CSV del piloto y carga la misma tesela local. Compara tres configuraciones de `suggestRepeaters` en el mismo proceso de Node. Cada llamada empieza con cachés de saltos vacías. Tras una llamada de calentamiento por método, se hacen tres rondas por trayecto rotando el orden para que cada método ocupe una vez cada posición. El script se detiene si la salida con descarte difiere de la exhaustiva.

Se cronometra la búsqueda desde el perfil A–B ya cargado, incluida la fase de un repetidor. Se excluyen descarga, construcción del perfil inicial, búsqueda lateral, renderizado y comparación de resultados. Se toma la mediana de tres tiempos por trayecto y se resumen esas 45 medianas mediante percentiles de rango más cercano. Para calcular la aceleración se divide el tiempo de cada método de referencia entre el del filtro en el mismo trayecto y se toma la mediana de los cocientes.

### Medición exploratoria en Arequipa

| Método | Mediana | Percentil 95 | Mediana de tiempo de referencia / tiempo con filtro |
|---|---:|---:|---:|
| Actual, hasta 90 candidatos | 72,12 ms | 92,48 ms | 4,42× |
| Enumeración completa | 470,61 ms | 529,49 ms | 28,97× |
| Todos los candidatos con filtro de extremos | 14,33 ms | 71,84 ms | 1,00× |

El filtro reprodujo las sugerencias exhaustivas en las 135 comparaciones de 45 trayectos. De estos, 20 tenían solución viable, 3 solo alternativas marginales y 22 ninguna sugerencia. Fue más rápido que la enumeración completa en los 45 y que la selección limitada en 39. En los casos 18, 29, 31, 41, 48 y 53, la mediana del filtro superó la del límite de 90. Por ejemplo, en el caso 31 el tiempo pasó de 66,78 a 82,31 ms, pero la altura por mástil bajó de 30 a 10 m.

La mediana de las razones frente al método actual fue 2,78× en los 20 casos con ruta viable y 5,78× en los otros 25. **La distribución de la dificultad influye en la lectura de la aceleración global.** Conviene publicar resultados separados por factibilidad.

[Mediciones por ronda](bench-arequipa.csv) en Node 26.13.0, Windows x64, Intel Xeon E5-2630 v3 a 2,40 GHz. Al repetir el experimento los tiempos se escriben en `node_modules/.vite/bench-repeaters.csv`. La opción `screenPairs` está desactivada por defecto. Para comparar todos los sitios se activó junto con `pairCandidates: samples.length`.

Estos datos miden el buscador sobre una única zona y longitud, en el mismo piloto que motivó la mejora. No demuestran un cambio de orden asintótico ni garantizan el rendimiento en navegador. El siguiente experimento debe reservar centros geográficos nuevos y variar la longitud, la densidad de candidatos y el relieve. Mantener por separado la evaluación del remuestreo, que afecta a ambos buscadores por igual cuando eligen los mismos sitios.

## 3. Cómo convertirlo en un artículo

### Complejidad y una extensión que vale la pena probar

Sean C los sitios admisibles, P los retenidos para pares, H las alturas, n el máximo de muestras de un perfil y K el límite de repetidores. Para el coste de **evaluación de radio** actual, un repetidor requiere O(H·C·n) y la fase de pares O(H·P²·n). Si se quita el límite y C crece con n, el segundo coste llega a O(H·n³). Estas expresiones omiten la ordenación final. La memoria merece una medición específica. La caché actual copia y conserva segmentos completos, por lo que solo las muestras copiadas pueden ocupar O((C + P²)·n), además de los resultados memorizados. El resumen de memoria del README subestima este término.

El filtro de extremos mantiene el mismo peor caso. Si M es el total de pares y alturas que pasan el filtro, el prototipo cuesta O(H·C·n + H·C² + M·n) para la fase de pares. Mantiene un bucle sobre todos los pares para contar descartes. Una implementación de producción podría cruzar solo las listas de extremos viables. El piloto vuelve a calcular los extremos para que la comparación sea independiente de la caché del buscador.

**Extensión implementada.** El [grafo por capas](../src/core/repeaterGraph.ts) evalúa saltos bajo demanda y guarda la primera altura viable de cada arista mediante búsqueda binaria sobre las cinco alturas. Esto reutiliza el analizador del planner. La aplicación busca primero una solución con uno o dos repetidores. Si hace falta, el grafo puede devolver una ruta con hasta diez repetidores en línea.

**Alternativa por evaluar.** La primera altura viable también puede obtenerse mediante un umbral geométrico. Para una muestra interior situada a fracción t entre sus extremos, sea L₀ la altura del rayo con las alturas fijas de A y B que correspondan y los mástiles variables a cero. Al subir los mástiles variables a h, el rayo sube α·h. Para A→R, α = t. Para R→B, α = 1−t. Para R→R, α = 1. La restricción de cada muestra da

```text
h ≥ (superficie + abultamiento terrestre + 0,6·radio_F1 − L₀) / α
```

Tomar el máximo sobre las muestras y cero, y redondear hacia arriba a la siguiente altura permitida. Con el modelo actual, una ruta que cumple ese despeje tiene pérdida de filo de cuchillo nula. El margen en espacio libre con las pérdidas fijas es entonces suficiente para comprobar el umbral de señal. Si ya es inferior a 15 dB, ningún aumento de altura permite ese salto en este modelo. Verificar numéricamente los casos de igualdad. Replantear la deducción si las pérdidas dependen de la altura, hay mástiles independientes o se permite operar sin visibilidad directa.

Para K > 2 construir un grafo por capas de número de saltos. Cada arista guarda la altura umbral, el margen y la disponibilidad estimada. Para cada altura permitida usar solo aristas factibles. Minimizar primero saltos y después altura. Dentro de la capa ganadora minimizar la suma de −ln(disponibilidad como fracción positiva) y desempatar por mayor margen mínimo. Esto conserva el supuesto actual de independencia de los saltos. La disponibilidad es un indicador modelado.

La fórmula geométrica permitiría calcular todos los umbrales en O(E·n) con perfiles fijos. El programa actual prueba un máximo de O(log(H+1)) alturas por arista. La búsqueda por capas recorre hasta O((K+1)·C²) pares de candidatos por altura. Véase el antecedente de [programación dinámica con límite de saltos](https://arxiv.org/abs/2211.07325). Para pasar a dos dimensiones se debe fijar el mismo conjunto de sitios en todos los métodos.

### Resultados del grafo

`npm run bench:graph` compara el grafo limitado a dos repetidores con la enumeración completa en los 58 trayectos bloqueados del piloto. Coincidieron en viabilidad, cantidad de repetidores, altura, disponibilidad estimada y margen mínimo. Con dos repetidores hubo 33 rutas viables en total, incluidas las 13 de un repetidor. Al elevar el límite a diez se obtuvieron 52 rutas viables. De las 19 adicionales, nueve requirieron tres repetidores y diez requirieron cuatro. Estos resultados usan perfiles recortados de A–B en la simulación.

La mediana del tiempo del grafo en Arequipa fue de 11,23 ms con límite de dos y 50,47 ms con límite de diez. El experimento cronometra el grafo con el perfil ya cargado y toma tres mediciones por configuración. En un caso sintético diseñado para necesitar diez repetidores, el tiempo fue de 22,23 ms con 89 muestras, 126,18 ms con 177 y 844,39 ms con 353. Las cifras corresponden a un proceso de Node 26.13.0 ejecutado en Windows x64, Intel Xeon E5-2630 v3. [Datos de la corrida](bench-repeater-graph.csv).

### Comparación de algoritmos

La comparación principal usa el mismo conjunto de sitios, el mismo perfil de terreno, el mismo analizador de radio y la misma prioridad de diseño. Se minimiza el número de repetidores y luego la altura común de mástil. Se desempata por mayor disponibilidad estimada y mayor margen del peor salto.

| Método | Qué se compara | Referencia |
|---|---|---|
| Enumeración completa | Prueba todas las combinaciones y da una referencia independiente de la búsqueda por grafos | Casos pequeños y piloto con hasta dos repetidores |
| Poda por factibilidad | Omite el salto central si los extremos ya impiden una ruta viable | Comparación aislada con la enumeración de pares |
| Grafo por capas, evaluación bajo demanda | Conserva una ruta por sitio y número de saltos. Calcula un salto cuando la búsqueda llega a él | Referencia exacta para el estudio con hasta diez repetidores |
| Grafo por capas, evaluación previa | Recorre las mismas capas después de evaluar todos los saltos admisibles | Aísla el efecto de evaluar los saltos bajo demanda |
| Programación dinámica en orden topológico | Recorre una vez los sitios por altura, en orden A–B, y conserva el mejor prefijo por sitio | Algoritmo exacto alternativo para el grafo dirigido |
| Búsqueda en haz, anchos 4 y 16 | Conserva hasta 4 o 16 prefijos por capa, ordenados por disponibilidad y margen | Mide el intercambio entre coste de búsqueda y calidad |

En orden topológico todos los predecesores se procesan antes de que se visite un sitio. Para una altura fija, un prefijo con menos saltos domina a otro que termina en el mismo sitio porque ambos admiten el mismo sufijo. Con igual número de saltos, el producto de disponibilidades y el mínimo de los márgenes preservan la prioridad al extender el prefijo en aritmética exacta. Los empates numéricos se comparan con una tolerancia de 10⁻¹⁰ en el experimento. La búsqueda en haz puede descartar el único prefijo con continuación viable. El experimento mide ese fallo aunque la ejecución sea más rápida.

Con C sitios y H alturas permitidas, un barrido topológico examina O(H·C²) pares en el peor caso. La búsqueda por capas, con un límite K de repetidores, examina O(H·(K+1)·C²). A estos recorridos se suma el coste de evaluar cada salto distinto. Se carga su perfil y se consulta O(log(H+1)) veces al analizador de radio de coste O(n), con n muestras por perfil. Para un haz de ancho B, se admiten hasta B prefijos por capa y se ordenan hasta C destinos, con un coste por capa de O(B·C + C log C) además del análisis de radio. La evaluación previa tiene las mismas transiciones que la búsqueda por capas bajo demanda y se distingue por el número de perfiles que calcula antes de recorrer el grafo.

Ejecutar `npm run bench:algorithms` para comparar las cinco configuraciones del grafo en los 58 trayectos bloqueados de Arequipa. Se miden cinco rondas por trayecto, rotando el orden para que cada configuración pase una vez por cada posición. Las cachés de saltos se crean de nuevo en cada corrida. El CSV registra tiempo, saltos distintos evaluados, llamadas al analizador, transiciones y discrepancia frente al grafo por capas bajo demanda. Los ensayos de enumeración y poda para dos repetidores se reproducen con `npm run bench:repeaters`.

| Configuración | Rutas viables | Llamadas al analizador | Mediana por caso | Percentil 95 |
|---|---:|---:|---:|---:|
| Capas, bajo demanda | 52 | 584 429 | 49,33 ms | 102,43 ms |
| Capas, evaluación previa | 52 | 1 204 738 | 87,16 ms | 131,97 ms |
| Orden topológico | 52 | 679 942 | 59,30 ms | 92,66 ms |
| Haz de ancho 4 | 14 | 331 316 | 34,22 ms | 61,76 ms |
| Haz de ancho 16 | 16 | 424 016 | 47,70 ms | 77,44 ms |

Las tres configuraciones exactas coincidieron en factibilidad y puntuación en los 58 casos. La evaluación bajo demanda evitó el 51,5 % de las llamadas al analizador frente a la evaluación previa con idénticas transiciones. El orden topológico recorrió menos transiciones que la búsqueda por capas bajo demanda, aunque evaluó más saltos en esta muestra. El haz de ancho 4 omitió 38 rutas viables y el de ancho 16 omitió 36. Entre las rutas que sí encontraron, diez requirieron más repetidores con ancho 4. Con ancho 16, seis requirieron más repetidores y una necesitó mayor altura. La regla del haz favorece prefijos con mayor disponibilidad y margen acumulados, aunque aún les quede gran parte del trayecto. Estos resultados corresponden a esa regla de ordenación y a los anchos probados.

Se suman las llamadas al analizador de una corrida por caso. Los percentiles se calculan sobre las 58 medianas individuales de cinco rondas. La corrida se hizo en Node 26.13.0, Windows x64, Intel Xeon E5-2630 v3. [Datos por caso y ronda](bench-repeater-algorithms.csv).

### Ampliación con heurísticas informadas y prueba fuera de Arequipa

La búsqueda en haz original elige prefijos de mayor disponibilidad en cada capa. Con un mismo número de saltos, esta regla puede favorecer rutas que avanzan poco. La ampliación evalúa si conviene incluir la distancia restante al destino y la viabilidad del salto final. Para comparar con la misma prioridad de diseño se conservan las alturas comunes de 10, 15, 20, 30 y 45 m, el límite de diez repetidores y la distancia mínima de 250 m entre nodos.

**Cota para los algoritmos exactos.** Sea L la pérdida máxima admisible obtenida al sumar potencia transmitida y ganancias de antenas y restar las pérdidas fijas, la sensibilidad expresada en dBm y el margen mínimo de 15 dB. Con f en MHz, el alcance máximo según espacio libre es D = 10^((L − 32,44)/20) / f en km. Como la difracción añade pérdida no negativa, un salto viable de longitud d cumple d ≤ D. Para salvar una distancia restante r hacen falta al menos ⌈r/D⌉ saltos. Esta cota usa la misma radio en todos los saltos. Con los parámetros predeterminados L = 133 dB y D ≈ 18,39 km. Para los trayectos de 18 km del piloto la cota vale uno en todos los sitios interiores, lo que limita su capacidad para orientar la búsqueda.

**Métodos.** A* ordena los prefijos por saltos realizados más la cota de saltos pendientes. La ramificación y poda explora en profundidad y descarta prefijos que exceden el presupuesto de saltos o que ya no pueden igualar al mejor resultado alcanzable. Ambos deben resolver los empates en saltos antes de decidir por disponibilidad y margen. El algoritmo voraz avanza al sitio viable más lejano. El haz informado da preferencia a los sitios que pueden alcanzar el destino en menos saltos y aprovecha la comprobación del salto final con el mismo perfil de terreno. Para aislar el efecto del criterio de selección se compara cada ancho del haz con la versión original del mismo ancho.

**Muestra.** Se conserva el piloto de 58 enlaces bloqueados y se generan 48 trayectos adicionales, dieciséis por zona. Las cuadrículas se centran en Cusco (−13,52, −71,75), Lima (−12,16, −76,72) y Loreto (−3,72, −73,32). Cada centro se desplaza ±0,05° en cada coordenada en las cuatro combinaciones posibles. Por cada ubicación se ensayan 12 y 24 km de sur a norte o de oeste a este. El identificador del CSV contiene la zona, los desplazamientos de latitud y longitud, la longitud nominal y el rumbo. Se incluyen todos los enlaces directos que el modelo clasifica como bloqueados. Las orientaciones y distancias de un mismo centro están relacionadas. Los recuentos son descriptivos.

**Reproducción.** Ejecutar `npm run bench:algorithms -- --extended` desde la raíz del repositorio. El archivo de salida es `node_modules/.vite/bench-extended.csv`. Cada configuración se calienta una vez y se ejecuta tres veces por caso, rotando el orden. Se mide la mediana por caso y después la mediana de esos valores. La verificación independiente de cada ruta seleccionada mediante la API de análisis y el remuestreo de sus saltos quedan fuera del cronómetro. La columna `resampled` registra el dictamen al recalcular cada salto con el mismo DSM y conservar ubicaciones y alturas. El remuestreo mide sensibilidad a la posición de las muestras.

Se ensayan las ocho configuraciones sobre cada enlace bloqueado. En las tres zonas nuevas, 15 de 16 enlaces en Cusco, 16 de 16 en Lima y 12 de 16 en Loreto cumplen el criterio de inclusión. El número de casos nuevos es 43, agrupados en doce centros geográficos. Los resultados de Arequipa sirven para el desarrollo del método. Para juzgar su generalización se usan los centros adicionales.


#### Resultados en los 43 trayectos nuevos

La referencia por capas encontró 38 rutas viables. La columna «Igual puntuación» cuenta las coincidencias en cantidad de repetidores, altura, disponibilidad y margen entre esos 38 casos. Las llamadas al analizador suman una ronda de los 43 trayectos. Los tiempos corresponden a la búsqueda con el perfil cargado en Node 26.13.0, Windows x64, Intel Xeon E5-2630 v3.

| Método | Viables | Igual puntuación | Llamadas | Mediana |
|---|---:|---:|---:|---:|
| Capas bajo demanda | 38 | 38 | 709 138 | 41,62 ms |
| A* | 38 | 38 | 520 063 | 27,55 ms |
| Ramificación y poda | 38 | 38 | 430 606 | 22,72 ms |
| Voraz | 38 | 14 | 13 374 | 1,82 ms |
| Haz original de ancho 4 | 7 | 0 | 304 447 | 34,77 ms |
| Haz informado de ancho 4 | 38 | 34 | 86 250 | 6,32 ms |
| Haz original de ancho 16 | 10 | 4 | 430 823 | 42,44 ms |
| Haz informado de ancho 16 | 38 | 38 | 236 973 | 14,75 ms |

El haz informado de ancho 16 igualó la puntuación de referencia en los 38 casos viables y requirió un 66,6 % menos de llamadas al analizador. En Arequipa igualó las 52 puntuaciones viables y tardó una mediana de 19,40 ms frente a 47,73 ms para la referencia. La coincidencia es empírica. Al descartar prefijos, el haz puede perder una ruta óptima en otros perfiles. En el conjunto nuevo, el algoritmo voraz encontró 38 rutas, pero en un caso usó más repetidores, en cuatro necesitó mayor altura con el mismo número de repetidores y en diecinueve perdió en el desempate.

El remuestreo mantuvo viables 31 de las 38 rutas elegidas por el haz informado de ancho 16 en las tres zonas nuevas, con 12 de 15 en Cusco, 11 de 11 en Lima y 8 de 12 en Loreto. En Arequipa se mantuvieron 44 de 52. Esta sensibilidad afecta incluso al método de referencia. La viabilidad medida aquí corresponde al modelo de radio y a la discretización empleados. [Resultados de las 2 424 ejecuciones](bench-extended.csv).

### Validación por salto y recuperación de rutas

Ejecutar `npm run bench:validation` para reproducir los [101 casos](bench-validation.csv). Se conserva el perfil A–B original y se usa la primera ruta del grafo por capas para aislar el efecto del remuestreo. Se excluyen la búsqueda lateral y las listas de varias sugerencias de la interfaz. Cada salto se vuelve a calcular en el mismo modelo de elevación. La prueba comprueba el dictamen original de cada caso contra el CSV extendido.

| Etapa | Casos viables de 101 |
|---|---:|
| Perfil original dividido en tramos | 90 |
| Remuestreo por salto sin redondear | 75 |
| Remuestreo por salto con coordenadas a cinco decimales | 76 |
| Tras buscar alternativas con esa precisión | 89 |

De los 15 casos que perdieron viabilidad inicialmente, uno cambió de dictamen solo por el redondeo. La búsqueda recuperó 13 de los 14 restantes. En seis aumentó la altura común sin aumentar el número de repetidores, en cinco cambió la ubicación con igual cantidad y altura, y en dos aumentó la cantidad. El caso 55 de Arequipa quedó marginal por despeje insuficiente de Fresnel en el primer salto. Se observaron hasta cuatro reintentos y ninguno alcanzó el límite de ocho. En 11 casos el grafo inicial no produjo una ruta viable.

Se volvieron a generar los perfiles de las 89 rutas aceptadas y se comprobó la coincidencia del dictamen, margen mínimo y disponibilidad. Es una comprobación de consistencia sobre el mismo terreno digital. El filtro inicial puede descartar saltos que serían viables al remuestrear. La eficacia fuera de estos casos y la concordancia con mediciones de campo siguen pendientes.

### Experimento recomendado

1. **Fijar las reglas antes de ampliar la muestra.** Separar los 64 casos exploratorios. Reservar zonas geográficas completas para la evaluación final, con costa, sierra y selva, distintas distancias y grados de relieve. No tratar orientaciones del mismo centro como observaciones independientes. Usar las teselas locales y publicar coordenadas, versión, parámetros y criterio de inclusión.
2. **Comparar en igualdad de condiciones.** Incluir enumeración completa en casos pequeños, método actual con límite de 90, filtro exacto de extremos y grafo con umbrales. Para K mayor que dos comparar contra un grafo completo y verificar casos pequeños por enumeración. Variar C, n y K por separado. Medir por separado el efecto de los sitios laterales y el de cambiar el algoritmo.
3. **Medir el coste de la decisión.** Registrar rutas viables omitidas, repetidores adicionales, exceso de metros por mástil, margen mínimo y cambios tras remuestreo. Sin tarifas verificadas, reportar metros, evitando convertirlos a dinero. Registrar por separado perfiles calculados, muestras procesadas, memoria máxima y tiempos mediano y p95, con calentamiento, repeticiones y caché fría y caliente. Presentar diferencias pareadas e intervalos de confianza por bloques geográficos.
4. **Separar algoritmo y física.** Para comparar algoritmos, congelar modelo, perfiles y desempates. Para validar propagación, medir potencia recibida con equipos y alturas conocidos, documentar alineación, canal y pérdidas y comparar sesgo, MAE y RMSE en dB sobre sitios reservados. Medir disponibilidad anual exige una serie temporal apropiada. Unas lecturas de potencia no bastan.

**Figuras propuestas.** Una curva de evaluaciones frente a metros adicionales al variar el límite de sitios, un perfil del caso 31 con ambas soluciones y una matriz del cambio de veredicto al remuestrear. Si solo se dispone de simulación, el resultado defendible es sobre optimización y estabilidad bajo un modelo declarado.

## 4. Modelos de propagación que conviene incorporar

| Modelo o recomendación | Uso pertinente | Prioridad para este planner |
|---|---|---|
| [UIT-R P.526-16](https://www.itu.int/rec/R-REC-P.526/es), § 4.5 | Difracción sobre un trayecto terrestre general con construcción de Bullington y Tierra esférica | Para varios cerros, comparar pérdidas en dB con el filo único actual. El veto geométrico a enlaces bloqueados puede ocultar diferencias si solo se compara el veredicto. |
| [UIT-R P.530-19](https://www.itu.int/rec/R-REC-P.530/es) | Diseño de radioenlaces terrestres con visibilidad directa, desvanecimiento multitrayecto y lluvia | Prioritaria para sustentar las estimaciones de indisponibilidad con los datos climáticos que exige cada método. |
| [Longley–Rice / ITM](https://its.ntia.gov/software/itm/) y [código de NTIA](https://github.com/NTIA/itm) | Terreno irregular, 20 MHz a 20 GHz, modo punto a punto | Comparador externo de pérdida básica en trayectos dentro de su dominio. Fijar clima, suelo, polarización y percentiles. Evitar sumar de nuevo FSPL y difracción si se usa la pérdida básica total. |
| [UIT-R P.1411-13](https://www.itu.int/rec/R-REC-P.1411) | Enlaces exteriores cortos en calles y sobre tejados | Elegir el submodelo urbano compatible con la frecuencia, geometría y distancia. |
| [Okumura–Hata y COST-231 Hata](https://nvlpubs.nist.gov/nistpubs/ir/2014/NIST.IR.7761r1.pdf#page=66) | Pérdida mediana para radio móvil. Hata clásico cubre 150–1500 MHz, COST-231 Hata 1500–2000 MHz | Reservar para un módulo de cobertura celular que controle también distancias y alturas según [ETSI TR 143 030, anexo B](https://www.etsi.org/deliver/etsi_TR/143000_143099/143030/18.00.00_60/tr_143030v180000p.pdf#page=25). Ambos quedan fuera de 5800 MHz. |
| [UIT-R P.1812-8](https://www.itu.int/rec/R-REC-P.1812) | Predicción punto a zona de 30 MHz a 6 GHz | Útil si el producto evoluciona a mapas de cobertura. |

Conviene separar en el código la geometría de obstáculos, la pérdida básica en dB y la probabilidad de interrupción. Cada modelo debe declarar qué devuelve y cuándo es aplicable. Mantendría el modelo actual fijo para el primer estudio algorítmico.

## 5. Edificios desde un archivo local

[Copernicus GLO-90](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) es un **modelo digital de superficie** (DSM). Puede incluir infraestructura y vegetación sin resolver edificios individuales. Sumar alturas completas al píxel puede contar dos veces el mismo obstáculo.

Para un ensayo urbano se puede descargar un rectángulo pequeño de Arequipa con el [cliente de Overture Maps](https://docs.overturemaps.org/getting-data/overturemaps-py/). Este ejemplo requiere uvx y conexión. El piloto anterior no usa edificios.

```powershell
uvx overturemaps download --bbox=-71.55,-16.41,-71.52,-16.39 -f geojson --type=building -o arequipa.geojson
```

1. Importar polígonos y multipolígonos GeoJSON en el navegador. Registrar versión de descarga, atribución y licencia. Medir qué porcentaje de huellas tiene [altura o número de pisos](https://docs.overturemaps.org/schema/reference/buildings/building/). No se comprobó esa cobertura en Arequipa.
2. Preferir una cota de suelo independiente y compatible en referencia vertical, más la altura del edificio. Si se dispone solo del DSM, mantenerlo como escenario separado. Distinguir altura declarada, estimada por pisos y desconocida. Para pisos usar rangos calibrados localmente y marcar incertidumbre.
3. Indexar las huellas en coordenadas métricas. Intersectar con el trayecto e insertar entradas y salidas del edificio aunque queden entre muestras. Evaluar también obstáculos laterales dentro del volumen de Fresnel protegido. Distinguir el mástil sobre azotea del mástil sobre terreno.
4. Comparar la superficie base, el modelo con edificios y una referencia independiente de campo. Reportar cambios de dictamen y, solo con esa referencia, falsos viables y falsos bloqueados. Esta sería una segunda línea de publicación si se consiguen alturas y mediciones confiables.
