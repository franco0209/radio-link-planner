# Plan de ejecución para GPT SOL · Fases 3, 4 y 5

## Orden de entrega

1. Guardar el estado inicial de investigación en Git local, revisando los archivos pendientes. Registrar revisión, versiones, parámetros y huellas de los datos. Empezar por la corrección web 5A, porque impide revisar una ruta ya aplicada. Mantener una referencia reproducible para las corridas.
2. Ejecutar la ablación de la fase 3 y comprobar la paridad histórica. Mientras corre, preparar las pruebas de interfaz. Medir rendimiento en una corrida aislada.
3. Usar el mismo motor para la fase 4 y para la integración 5B. Entregar cada bloque con pruebas, resultados reproducibles, limitaciones y actualización de ESTADO.md. Las cifras siguientes son referencias o criterios de aceptación.

## Fase 5A · Reoptimizar una ruta existente

### Diagnóstico en el código

- App.tsx, líneas 109–165. routeKey contiene posiciones. analyzeRoute sí reacciona a las alturas y parámetros. La invalidación de sugerencias depende de routeKey y params y omite cambios exclusivos de altura de repetidores. El efecto de terreno debe ignorar resoluciones y errores tardíos incluso cuando el proveedor local termina después de cancelar.
- App.tsx, líneas 250–306 y 337–410. canSuggest exige enlace bloqueado y cero repetidores. suggest y applySuggestion también rechazan rutas equipadas. El panel de sugerencias y AlgorithmPanel quedan ocultos. compare y suggest usan hopSamples[0], que en una ruta equipada representa A–R1. Al retirar las restricciones hay que obtener explícitamente A–B.
- ResultPanel.tsx ofrece elevar los dos extremos del peor salto según el despeje. Esa operación puede modificar otro salto, superar límites del formulario o dejar insuficiente el margen. Comprobar la ruta completa antes de prometer una solución.
- services/repeaterSearch.ts mide búsqueda y valida candidatos con reintentos. core/algorithms.ts selecciona estrategia de búsqueda. El objetivo de diseño debe ser un control independiente de la estrategia.

### Comportamiento esperado

Con A y B definidos, el usuario puede pulsar **Reoptimizar** aun con repetidores o dictamen marginal o viable. Al editar una ruta calculada, actualizar primero el diagnóstico de su diseño actual. Tras estabilizarse los valores válidos durante 400 ms, iniciar automáticamente la búsqueda de mejoras. Respetar el diseño manual hasta pulsar **Aplicar**. Mostrar estado de evaluación, cancelar, reintentar y deshacer el último cambio aplicado. Evitar ciclos tras aplicar, deshacer o cerrar una propuesta. Un cambio de idioma, zoom o puntero carece de efecto sobre el cálculo.

Mostrar el salto limitante, razón, margen y despeje. Comparar cada propuesta con la ruta actual bajo los parámetros nuevos. Mostrar cambios en cantidad, altura máxima, metros totales, margen mínimo y disponibilidad. Si el diseño sigue siendo viable, ofrecer alternativas mejores según el objetivo activo. Si hay empate conservar la ruta actual. Si ninguna mejora, indicar el alcance examinado. Distinguir búsqueda incompleta, falta de datos, simulación plana y ausencia de ruta viable en el espacio explorado.

### Motor y estado

1. Mantener tres identificadores estables. Terreno por extremos ordenados, precisión, fuente, versión y muestreo. Diseño por A, B, lista ordenada de sitios y todas sus alturas. Evaluación por diseño, parámetros completos, objetivo, restricciones, algoritmo y procedencia del terreno. Reutilizar perfiles al cambiar radio y alturas. Invalidar las métricas de radio correspondientes.
2. Al cambiar entradas, incrementar revisión, abortar solicitudes y terminar el worker anterior. Limpiar propuestas, previsualizaciones, errores y comparaciones de la revisión anterior. Comprobar revisión y señal después de cada espera y antes de publicar cualquier resultado o aplicar. Mantener una única búsqueda automática por revisión. Si solo cambia el objetivo, reutilizar la frontera válida y volver a ordenar.
3. Obtener el perfil directo A–B aunque existan repetidores. Analizar además la ruta instalada por sus saltos reales. Reutilizar la caché de App.tsx y elevation.ts. Separar terreno plano y DEM. Aplicar el mínimo de 0,5 km a la búsqueda global sobre A–B y mantener los controles geométricos por salto.
4. Construir candidatos en este orden de presentación. Ruta directa sin repetidores si es viable, ajuste de alturas en los sitios actuales, rediseño de ubicaciones sobre A–B, y alternativa lateral cuando proceda. Incluir la opción de conservar sitios y bloquear alturas individualmente. Con sitios fijos, limitar la búsqueda a diseños compatibles. Mantener fijas las alturas A y B por defecto. Presentar cambios de extremos como opción explícita.
5. Verificar cada finalista con coordenadas a cinco decimales y perfiles efectivos mediante analyzeRoute. Usar el mismo veredicto que al aplicar. Eliminar duplicados por coordenadas ordenadas y alturas. Comparar primero viabilidad, luego objetivo y desempates estables. Mostrar alternativas marginales como parciales. Si el enlace directo resuelve el problema, permitir aplicar una lista vacía de repetidores.
6. Previsualizar sobre mapa y perfil, con la ruta activa distinguible. Aplicar de forma atómica sitios, alturas, perfiles, URL y métricas. Deshacer recupera el diseño anterior bajo la misma radio. Probar que enlaces compartidos anteriores siguen cargando y que se puede recalcular desde ellos.

### Algoritmo de ajuste de alturas con ubicaciones fijas

Usar programación dinámica sobre la cadena A, R1, …, Rk, B. Cada sitio admite su altura actual y la escalera de 10, 15, 20, 30 y 45 m dentro de los límites definidos. Un sitio bloqueado admite solo su valor actual. Para cada salto y pareja de alturas calcular una sola vez la viabilidad y margen con analyzeLink y hopParams. Descartar transiciones inviables. Para minimizar suma de metros acumular alturas interiores, guardar predecesor y resolver empates por margen del peor salto. Para comparar simultáneamente suma, máximo y margen mantener etiquetas no dominadas por sitio y altura final. Coste de evaluación O(k H²) pares de alturas, más el coste de propagación de etiquetas. Verificar frente a fuerza bruta en cadenas pequeñas. Un margen insuficiente aun con pérdida de difracción cero exige otra geometría o parámetros de radio.

## Fase 3 · Ablación completa a 5.800 MHz

Reutilizar scripts/bench-pareto.ts, bench-repeater-cases.ts y analyze-pareto.py. Ejecutar primero el piloto de 101 y luego los 1.141 casos reservados, sin mezclar cohortes. Referencia histórica adicional con ocho reintentos. Diseño factorial con idénticos sitios, alturas comunes, límites, desempates y modelo.

| Variante | Selección | Remuestreo |
|---|---|---|
| A | Menos repetidores | Una vez después de seleccionar |
| B | Menos metros | Una vez después de seleccionar |
| C | Menos repetidores | Integrado por arista |
| D | Menos metros | Integrado por arista |

- Ejecutar npm.cmd run bench:pareto -- --holdout --ablation y analizar con python scripts/analyze-pareto.py node_modules/.vite/bench-pareto-holdout-ablation.csv --holdout. Para particionar, usar rutas distintas y validar unión, IDs únicos, cuatro filas por caso para las variantes, coordenadas y ausencia de faltantes antes del análisis. Conservar CSV comprimido, resumen y manifiesto de corrida.
- Verificar el piloto A/B/C/D = 76/73/89/89 y 69 enlaces comunes. En la reserva, comprobar referencia 1.042 y C/D 1.047. Investigar diferencias antes de sustituir referencias.
- Calcular viabilidad en todos los casos, transiciones pareadas y diferencias de proporción. Para metros usar el subconjunto viable en las cuatro variantes, publicar su tamaño y exclusiones. Medir A−B, C−D, A−C, B−D e interacción (C−D)−(A−B). Obtener IC exploratorios por remuestreo de zonas dentro de cada estrato, conservando las parejas. Reportar por zona y sensibilidad al omitir cada una. Los 27 bloques están agrupados en nueve zonas.
- Medir carga, grafo, validación y total por separado. La duración de una frontera se repite en varias filas. Contar cada ejecución una vez. Definir una medida común de perfiles y llamadas al analizador. Para tiempos usar calentamiento, diez rondas rotadas en muestra fija estratificada, mediana y p95 por caso, caché fría y caliente documentadas.
- Entregar tabla factorial, matriz de cambios de viabilidad y figura de diferencias por zona. Distinguir el efecto de validar una vez del efecto de la política histórica de reintentos.

## Fase 4 · Sensibilidad a la frecuencia

- Generalizar el generador para conservar los 1.296 trayectos geométricos antes de filtrar. Mantener ID geográfico común y añadir frecuencia, configuración y variante a la clave de cada fila. Actualizar el analizador, que actualmente indexa solo por caso. La web usa 2.437, 5.800 y 11.000 MHz para las tres bandas propuestas.
- Experimento principal controlado con radio idéntica salvo freqMHz. Recalcular enlace directo, Fresnel, pérdidas, margen, disponibilidad y factibilidad de aristas por frecuencia. Reutilizar terreno. Congelar las reglas de selección antes de observar resultados. Para inferencias sobre equipos, ejecutar aparte perfiles respaldados por fichas técnicas y documentar las limitaciones del modelo.
- Por banda clasificar directo viable, marginal o bloqueado. Para directo viable incluir cero repetidores. Reportar por separado los bloqueados comunes y los específicos de cada banda. Comparar los mismos trayectos al estimar diferencias. Reproducir la cohorte de 1.141 bloqueados a 5.800 MHz.
- Para cada par ordenado de bandas, aplicar el diseño de origen bajo la radio destino, después ajustar alturas fijas en ubicación y finalmente rediseñar. Medir cuántos enlaces pierden viabilidad, cuántos se recuperan en cada paso y cuántos permiten ahorrar infraestructura aun siendo viables. Informar denominadores y casos sin diseño de origen. Validar los seis sentidos de cambio y publicar ejemplos reutilizables por la web.
- Entregar matrices de transición, diferencias pareadas por banda y relieve, y archivo de casos de regresión. Las mediciones de campo siguen como validación independiente.

## Fase 5B · Pareto interactivo

Extraer de bench-pareto.ts los selectores puros compartidos con la web. Ofrecer menos repetidores, menor altura máxima, menos metros totales, mayor margen mínimo y vista de frontera. Para alturas desiguales sumar valores individuales. Calcular el mínimo de margen sobre todos los saltos. Usar la ruta actual como referencia, con valores y diferencias en cada fila. Mostrar número de sitios, alturas y coste de cambiar sitios por separado.

Ejecutar findRepeaterFrontier en un worker con teselas locales precargadas y muestreo síncrono por arista. El callback hopProfile actual es síncrono y fetchTerrainProfile es asíncrono. Aprovechar sampleTile, sampleCountFor y samplePath. Evitar peticiones remotas por cada arista. Con cobertura parcial, ofrecer búsqueda acotada y validación de finalistas, señalando su alcance. Limitar memoria de caché y permitir cancelar. Mantener el comparador de algoritmos distinguible del selector de objetivos. Diferenciar frontera exacta sobre la línea y alturas comunes, ajustes de sitios fijos y candidatos laterales heurísticos. Traducir ES/EN/PT y verificar escritorio y móvil.

## Pruebas de aceptación para SOL

Caso 2 de Arequipa. A (−16,60723, −71,75971), B (−16,49277, −71,64029). Parámetros predeterminados, extremos de 10 m. Con la frontera integrada y prioridad en cantidad y luego altura, aplicar a 5.800 MHz los cuatro sitios de 10 m siguientes.

| Sitio | Latitud | Longitud |
|---|---:|---:|
| R1 | −16,59878 | −71,75089 |
| R2 | −16,58880 | −71,74046 |
| R3 | −16,55500 | −71,70519 |
| R4 | −16,50122 | −71,64910 |

Resultados comprobados con el motor local y las teselas del proyecto. Restaurar el diseño inicial antes de cada cambio. Las alternativas corresponden a la búsqueda sobre la línea con altura común.

| MHz | Ruta inicial reevaluada | Margen mínimo | Alternativa viable de referencia |
|---:|---|---:|---|
| 5800 | Viable | 21,75 dB | 4 × 10 m |
| 2437 | Marginal | 29,28 dB | 4 × 10 m con cambio de sitios |
| 11000 | Viable | 16,19 dB | 4 × 10 m |
| 915 | Marginal | 37,79 dB | 4 × 15 m |
| 24125 | Marginal | 9,37 dB | 6 × 45 m |

1. Probar también una ruta viable sobredimensionada. Poner los cuatro mástiles iniciales a 45 m a 5.800 MHz y pedir mínimos metros. Debe ofrecer como mínimo la reducción de 180 a 40 m conservando viabilidad. Probar una ruta que pueda volver al enlace directo.
2. Cambiar rápidamente frecuencia, potencia, ganancias, sensibilidad, pérdidas, alturas y objetivo. Simular respuestas fuera de orden y errores tardíos. Solo la última revisión puede actualizar la interfaz. Cambiar solo la altura de R2 debe invalidar comparaciones y propuestas y reutilizar el terreno.
3. Arrastrar, añadir, eliminar, invertir A/B y cargar una URL anterior. Verificar candidatos laterales y manuales, sitios bloqueados, límites de altura, 0/1/2/10 repetidores y cancelación durante carga, cálculo y validación. Probar terreno plano, DEM ausente, recuperación de red y ausencia de solución.
4. Comprobar que aplicar y deshacer reproducen mapa, perfil, URL, alturas y dictamen. El primer salto jamás sustituye al perfil A–B. Probar que dos diseños con igual número y altura pero distintas ubicaciones siguen siendo distinguibles.
5. Ejecutar npm.cmd test y npm.cmd run build. Añadir pruebas de regresión del motor, del ciclo de invalidación y de los flujos web anteriores. Verificar en navegador los casos de Arequipa y documentar resultados, tiempos y limitaciones antes de cerrar cada fase.
