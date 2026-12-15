# Optimización multiobjetivo de repetidores con perfiles de terreno por salto

## Pregunta y diseño del experimento

¿Cuántos metros de mástil se pueden ahorrar al elegir entre rutas viables con distintos números de repetidores y márgenes? La unidad de comparación es un enlace directo bloqueado. El resultado primario es la diferencia pareada en metros totales de mástil entre la ruta de menor altura total y la ruta del planificador de referencia. Se registran, además, la cobertura de rutas viables, el número de repetidores, la altura común, el margen del peor salto y la disponibilidad estimada.

El planificador de referencia utiliza el grafo por capas y hasta ocho reintentos después de remuestrear. La nueva búsqueda evalúa cada salto directamente sobre un perfil propio del mismo DSM Copernicus de 90 m, tras redondear las coordenadas a cinco decimales. En ambas búsquedas se usan los mismos candidatos sobre el tramo A–B, la separación mínima nominal de 250 m, hasta diez repetidores y las alturas comunes de 10, 15, 20, 30 y 45 m. Los extremos permanecen a 10 m. El escenario usa 5,8 GHz, un despeje mínimo del 60 % de Fresnel y un margen mínimo de 15 dB. El banco recalcula el dictamen, margen, disponibilidad y longitudes de cada ruta viable guardada, con la misma fuente de terreno y el mismo modelo.

El grafo es dirigido y acíclico. Cada estado de la programación dinámica contiene el sitio final, la altura común y el número de saltos. Para ese estado basta conservar el prefijo con mayor margen mínimo, porque el margen de cualquier extensión es el mínimo de ese valor y el margen del nuevo salto. En destino se descartan las rutas dominadas en cantidad de repetidores, altura y margen mínimo. Los metros de mástil se calculan como cantidad por altura común, por lo que sus mínimos también se encuentran en esta frontera. Dos rutas con los mismos valores objetivos pueden tener valores distintos de disponibilidad. Esta se reporta como descriptor de la ruta elegida.

Se extraen cuatro diseños de la frontera por caso. Cada uno prioriza respectivamente menos repetidores, menor altura por mástil, menos metros totales o mayor margen mínimo. El conjunto de la frontera conserva las demás alternativas. La optimalidad corresponde a sitios discretos, alturas comunes y un único modelo de propagación.

## Piloto exploratorio

En los 101 enlaces de los experimentos anteriores, ambos métodos produjeron rutas viables en los mismos 89 casos. Entre ellos, minimizar metros redujo la altura total en 27 casos y conservó los mismos metros en 62. El máximo ahorro fue de 130 m. Veintidós rutas usaron más repetidores, con un incremento máximo de dos. El margen mínimo subió en 20 casos, bajó en 5 y se mantuvo en 64. La mayor pérdida de margen fue de 2,25 dB, dentro del requisito de 15 dB. Para la alternativa de máximo margen, la mediana de las diferencias pareadas fue de +14,77 dB y +390 m. [Resultados por caso](bench-pareto.csv) · [Figura exploratoria](img/pareto-pilot.png) · [Comparador interactivo](pareto-explorer.html).

## Ablación en el piloto

Se cruzaron dos objetivos de selección con dos momentos para remuestrear el terreno. Las cuatro variantes usan la misma programación dinámica, los mismos candidatos, alturas y desempates para cada objetivo. Con validación posterior se escoge una ruta sobre el perfil nominal y se remuestrea esa ruta una vez. Con validación integrada se remuestrean los saltos durante la búsqueda. La referencia histórica con hasta ocho reintentos se conserva como comparación adicional.

| Momento del remuestreo | Objetivo | Rutas viables de 101 |
|---|---|---:|
| Después de seleccionar la ruta | Menos repetidores | 76 |
| Después de seleccionar la ruta | Menos metros de mástil | 73 |
| Durante la búsqueda | Menos repetidores | 89 |
| Durante la búsqueda | Menos metros de mástil | 89 |

Entre los 69 enlaces viables con las cuatro variantes, cambiar el objetivo de menos repetidores a menos metros ahorró en promedio 6,52 m con remuestreo posterior y 7,97 m con remuestreo integrado. La diferencia entre esos ahorros fue de 1,45 m. El contraste de viabilidad incluye los 101 enlaces. El contraste de metros corresponde al subconjunto común de 69. [Datos de la ablación](bench-pareto-ablation.csv).

## Muestra geográfica

La cuadrícula fija incluye nueve zonas nuevas en costa, sierra y selva. Cada zona tiene tres bloques separados 0,32° en latitud. Cada bloque contiene seis centros de trayecto. Se ensayan cuatro distancias nominales de 8, 14, 20 y 26 km en dos rumbos por centro. El criterio de inclusión conserva todos los enlaces bloqueados a 5,8 GHz con los parámetros predeterminados. El generador fija las coordenadas y registra las de cada enlace incluido en el CSV.

Los intervalos exploratorios del 95 % se obtienen con 5.000 réplicas de bootstrap por zona, estratificadas por costa, sierra y selva. Un remuestreo de zona conserva juntos sus tres bloques y sus trayectos. Cada estrato contiene tres zonas. La cuadrícula de nueve zonas limita la extrapolación nacional. Al omitir una zona a la vez, el ahorro medio al minimizar metros se mantuvo entre 9,18 y 10,91 m por enlace comparable. Los efectos de diseño se calculan sobre los casos con ruta viable para ambos métodos. Las ganancias y pérdidas de viabilidad se cuentan sobre toda la muestra.

## Resultados en las zonas reservadas

De los 1.296 trayectos generados, 1.141 fueron bloqueados en el enlace directo. Se incluyeron 367 de costa, 408 de sierra y 366 de selva. La búsqueda actual obtuvo 1.042 rutas viables y la búsqueda sobre perfiles por salto obtuvo 1.047. Conservó los 1.042 casos viables de la referencia y encontró cinco adicionales.

| Objetivo | Casos que reducen metros | Casos que aumentan metros | Cambio medio en metros | Cambio medio del margen mínimo |
|---|---:|---:|---:|---:|
| Mínimo número de repetidores | 54 | 6 | −0,65 m | +0,00 dB |
| Mínima altura común | 323 | 55 | −9,87 m | +0,84 dB |
| Mínimos metros totales | 327 | 0 | −10,26 m | +0,37 dB |
| Máximo margen mínimo | 1 | 1.041 | +295,00 m | +15,36 dB |

En los 1.042 casos con ambas rutas viables, minimizar metros redujo la altura total en el 31,4 %. El ahorro medio fue de 10,26 m por enlace (IC 95 % por zona, 8,70–11,99 m) y el ahorro mediano fue de 0 m. Esta opción añadió repetidores en 286 casos y redujo su número en uno. El margen mínimo cambió en promedio +0,37 dB (IC 95 %, +0,24 a +0,51 dB) y bajó en 81 casos. Todas las alternativas viables cumplen el umbral de 15 dB por salto. [Datos por caso, CSV comprimido](bench-pareto-holdout.csv.gz) · [Figura de evaluación](img/pareto-holdout.png).

La comparación principal combina el cambio de objetivo y el uso de perfiles por salto desde el inicio. La columna de mínimo número de repetidores aproxima el efecto de incorporar ese remuestreo con un criterio de cantidad y altura similar al actual. También cambia el desempate, que en la frontera se hace por margen y en el planificador de referencia por disponibilidad y luego margen. Las cinco rutas nuevas corresponden al cambio en la búsqueda de trayectos factibles, compartido por los cuatro objetivos. En los mismos 1.042 casos, al seleccionar dentro de la frontera integrada, minimizar metros ahorró 9,61 m en promedio frente a minimizar repetidores. El contraste frente al planificador histórico con prioridad en repetidores combina cambios de evaluación y desempate y aporta 0,65 m del ahorro medio total.

## Reproducción

```powershell
npm.cmd run bench:pareto
npm.cmd run bench:pareto -- --ablation docs/bench-pareto-ablation.csv
python scripts/analyze-pareto.py docs/bench-pareto-ablation.csv
npm.cmd run bench:pareto -- --holdout
python scripts/analyze-pareto.py node_modules/.vite/bench-pareto-holdout.csv --holdout --figure pareto-holdout.png
```

La ejecución admite particiones, por ejemplo `npm.cmd run bench:pareto -- --holdout --shard=1/8 parte-1.csv`. Pasar las ocho partes a `analyze-pareto.py` para combinar sus observaciones. La figura requiere Matplotlib. El CSV registra una medición por caso y método. El tiempo de las particiones concurrentes incluye la contención local y queda como dato exploratorio. El perfil A–B se carga antes de iniciar la medición. La nueva búsqueda registra perfiles por arista evaluada y la referencia registra perfiles solicitados durante la validación.

## Antecedentes y alcance

La búsqueda de repetidores punto a punto en zonas montañosas ya se estudió con modelos digitales de elevación. La selección multiobjetivo de repetidores también tiene antecedentes en redes de sensores y en topologías de retransmisión. La contribución que se evalúa aquí es la comparación pareada entre la política actual y la frontera exacta para un trayecto discreto, con el remuestreo por salto incorporado al propio grafo y un conjunto geográfico reproducible. [Encontrar repetidores para enlaces punto a punto con NLOS, SBrT 2018](https://biblioteca.sbrt.org.br/rails/active_storage/blobs/eyJfcmFpbHMiOnsibWVzc2FnZSI6IkJBaHBBZ1FIIiwiZXhwIjpudWxsLCJwdXIiOiJibG9iX2lkIn19--f784e96f3ccc088b8ded8745c6ad4fc0d9d816ab/SBrT_2018_paper_6.pdf?disposition=attachment) · [Optimización multiobjetivo en redes de sensores](https://pubmed.ncbi.nlm.nih.gov/30736434/) · [Topologías de microondas con optimización de alturas](https://link.springer.com/article/10.1186/s41601-021-00189-9).

La suma de alturas es una medida geométrica de infraestructura. Presupuestar una instalación además requiere emplazamiento, permisos, acceso, energía y costos unitarios. Las predicciones provienen del DSM y del modelo de propagación. Contrastar la precisión física requiere medir potencia recibida en campo. Quedan por evaluar otras frecuencias, resolución del terreno y búsqueda lateral.

## Ablación en las nueve zonas reservadas

Se replicaron las cuatro variantes del piloto en 1.141 enlaces. Las filas comparables con el benchmark geográfico anterior coincidieron en coordenadas, sitios, viabilidad, metros y margen. La referencia con reintentos mantuvo 1.042 rutas viables.

| Variante | Rutas viables |
|---|---:|
| Remuestreo posterior, menos repetidores | 797 |
| Remuestreo posterior, menos metros | 785 |
| Remuestreo integrado, menos repetidores | 1.047 |
| Remuestreo integrado, menos metros | 1.047 |

En los 734 enlaces viables con las cuatro variantes, cambiar a mínimos metros ahorró 6,81 m con remuestreo posterior (IC 95 % de 5,54 a 8,21 m) y 6,68 m con remuestreo integrado (IC 95 % de 5,63 a 7,92 m). La interacción estimada fue de −0,13 m (IC 95 % de −0,42 a +0,20 m). El remuestreo integrado tuvo mayor cobertura en esta muestra. El ahorro en metros se estima para la cohorte común y los intervalos se basan en nueve zonas.

[Datos completos](bench-pareto-holdout-ablation.csv.gz) · [Resumen y transiciones](bench-pareto-holdout-ablation-summary.json) · [Figura por zona](img/ablation-by-zone.png)

## Evaluación multifrecuencia

La fase 4 usa la cuadrícula de 1.296 trayectos y mantiene fijos sitios candidatos, modelo de terreno y parámetros de radio salvo la frecuencia. Se simulan 2.437, 5.800 y 11.000 MHz. El criterio nominal sobre el perfil A–B reproduce la cohorte de 1.141 bloqueados de referencia a 5.800 MHz. La alternativa directa se verifica con el perfil de las coordenadas que se usarían al aplicar. Para comparar bandas se usa el mismo identificador geográfico.

Para cada par ordenado de frecuencias, se evalúa primero el diseño de origen conservando sitios y alturas. Si pierde viabilidad se compara el mejor ajuste discreto de alturas en los mismos sitios con un rediseño sobre A–B. Los casos de origen directo tienen cero repetidores. Se cuentan aparte los casos sin diseño de origen y los casos donde una ruta viable puede ahorrar metros de mástil. Las alturas se simulan con el mismo presupuesto de radio en las tres bandas y no representan equipos distintos.

```powershell
npm.cmd run bench:frequencies
python scripts/analyze-frequencies.py node_modules/.vite/frequencies.json --figure frequency-transitions.png
```

Para dividir la corrida, pasar índice de partición, total de particiones y archivo de salida. El análisis comprueba el total de 1.296 identificadores únicos.

En los 1.296 trayectos se encontraron 1.196, 1.202 y 1.202 diseños viables a 2.437, 5.800 y 11.000 MHz, respectivamente. Se verificaron los 3.600 diseños con perfiles independientes por salto. Los 1.141 casos bloqueados sobre el perfil nominal fueron comunes a las tres frecuencias con estos parámetros.

| Cambio de frecuencia (GHz) | Diseños de origen que pierden viabilidad | Recuperados ajustando alturas | Recuperados adicionalmente al rediseñar |
|---|---:|---:|---:|
| 2,437 a 5,800 | 152 | 0 | 152 |
| 2,437 a 11,000 | 643 | 0 | 642 |
| 5,800 a 2,437 | 577 | 524 | 47 |
| 5,800 a 11,000 | 672 | 0 | 671 |
| 11,000 a 2,437 | 738 | 686 | 45 |
| 11,000 a 5,800 | 472 | 449 | 22 |

La recuperación adicional cuenta solo los casos que conservar los sitios y reajustar alturas no resolvió. El archivo registra denominadores, cobertura y resultados por región. [Resumen multifrecuencia](bench-frequencies-summary.json) · [Diseños y transiciones](bench-frequencies.json.gz) · [Figura de recuperación](img/frequency-transitions.png)

## Tiempo de cálculo en una muestra de 8 km

Medición aislada en Windows con Node 26.13.0 e Intel Xeon E5-2630 v3. Se eligió un enlace bloqueado de 8 km por zona. Cada configuración tuvo un calentamiento y diez rondas con orden rotado. La caché fría reinicia las teselas del banco y la caliente precarga terreno. El tiempo total cubre perfil base, búsqueda y comprobación del candidato con menos metros. Se reportan la mediana de las medianas y la mediana de los p95 por caso.

| Configuración | Mediana | p95 |
|---|---:|---:|
| Posterior, caché caliente | 14,0 ms | 28,2 ms |
| Integrada, caché caliente | 63,4 ms | 83,0 ms |
| Posterior, caché fría | 30,5 ms | 46,5 ms |
| Integrada, caché fría | 78,5 ms | 101,9 ms |

Los tiempos corresponden a la búsqueda en esta submuestra de 8 km. [Mediciones por caso y ronda](bench-pareto-timing.csv)

## Tiempo de cálculo por distancia

Se eligió el caso central en el orden de generación de los enlaces directos bloqueados de cada zona y distancia nominal. Las nueve zonas y cuatro distancias aportan 36 enlaces. Tras un calentamiento se registraron diez rondas por configuración, con orden rotado, para un total de 1440 mediciones.

Cada celda muestra en milisegundos la mediana de las nueve medianas y la mediana de los nueve percentiles 95, separados por una barra. El percentil por enlace se calculó con interpolación lineal inclusiva sobre diez rondas.

| km | Posterior caliente | Posterior fría | Integrada caliente | Integrada fría |
|---:|---:|---:|---:|---:|
| 8 | 17,2 / 22,0 | 30,0 / 41,5 | 62,7 / 84,1 | 81,9 / 106,9 |
| 14 | 74,1 / 85,4 | 98,6 / 112,8 | 289,5 / 340,0 | 303,8 / 348,4 |
| 20 | 189,0 / 230,9 | 189,0 / 274,7 | 808,5 / 868,4 | 799,8 / 938,1 |
| 26 | 392,8 / 443,0 | 398,0 / 457,9 | 1596,5 / 1849,1 | 1660,3 / 1832,8 |

El tiempo incluye la carga local del perfil, la búsqueda y, cuando hay candidato, la comprobación final del diseño con menos metros de mástil. La variante integrada también remuestrea durante la búsqueda. Quedan fuera la red y la interfaz. Las pruebas de desarrollo compartieron el equipo durante parte de esta ejecución. Los resultados son exploratorios y conviene repetirlos con carga controlada antes de publicar cifras de rendimiento.

Para reproducir la serie, ejecutar `npm run bench:pareto-timing -- node_modules/.vite/timing-all.csv`. [Mediciones de las cuatro distancias](bench-pareto-timing-extended.csv)
