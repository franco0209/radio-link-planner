# Estado del planner · 13 de diciembre de 2026

La versión local incluye la validación por salto y el comparador. La última publicación confirmada en GitHub Pages corresponde a `754d6ad`, anterior a estos cambios.

## Retomar la sesión

Desde la raíz del repositorio, con Node 22, ejecutar `npm.cmd ci` si faltan las dependencias. Para iniciar la aplicación en PowerShell usar `npm.cmd run dev -- --host 127.0.0.1 --port 5173` y abrir el [caso de Arequipa con cuatro repetidores](http://127.0.0.1:5173/?lang=es#a=-16.60723%2C-71.75971&b=-16.49277%2C-71.64029).

1. Pulsar **Comparar todos**. El panel evalúa el modo automático y diez configuraciones sobre la línea A–B. La cancelación conserva las filas terminadas.
2. Seleccionar **A*** y pulsar **Sugerir repetidores**. Con los parámetros predeterminados, la solución sobre la línea tiene cuatro mástiles de 10 m. Las sugerencias también pueden incluir una alternativa lateral con un repetidor.
3. Ejecutar `npm.cmd test` y `npm.cmd run build` antes de publicar. Al cierre pasaron 93 pruebas y la compilación. El usuario confirmó el funcionamiento del comparador local.

## Resultados para el artículo

En los 101 enlaces bloqueados, el grafo por capas propuso 90 rutas viables sobre el perfil original. Al recalcular los saltos, 75 conservaron la viabilidad. El redondeo a cinco decimales recuperó una y la búsqueda de alternativas recuperó otras 13. El resultado final fue de **89 rutas viables**. El caso 55 de Arequipa quedó marginal por despeje de Fresnel. El máximo observado fue de cuatro reintentos de los ocho permitidos.

- `npm.cmd run bench:validation` regenera los [resultados por caso](bench-validation.csv). La comprobación usa el mismo modelo de superficie y requiere validación de campo para evaluar precisión física.
- `npm.cmd run bench:algorithms -- --extended` reproduce el experimento de ocho configuraciones y tres rondas. Comparar con las [2 424 filas de referencia](bench-extended.csv). El panel interactivo mide una sola ejecución con reintentos y excluye la carga y validación del terreno.
- Consultar el [protocolo del artículo](INVESTIGACION.md) y la [metodología del planner](METHODOLOGY.md).

## Próximo trabajo propuesto

Definir y probar objetivos alternativos de optimización. Conservar como referencia el orden actual por cantidad de repetidores, altura común, disponibilidad y margen mínimo. Para comparar costos monetarios se necesitan precios verificables. Después, ampliar la muestra por zonas geográficas, preparar gráficas e intervalos de confianza y redactar el manuscrito.

## Avance multiobjetivo

La búsqueda multiobjetivo y su banco experimental están documentados en [PARETO.md](PARETO.md).

## Reoptimización en la web

La ruta actual se recalcula cuando cambian las entradas. Tras 400 ms con entradas estables se buscan mejoras bajo el objetivo activo. Cambiar el objetivo reordena los candidatos disponibles o reactiva las sugerencias después de aplicar un diseño. Cambiar la frecuencia invalida los resultados anteriores.

«Conservar ubicaciones» permite ajustar únicamente alturas y se desactiva al quitar el último repetidor. Fijar un repetidor individual conserva su posición y altura. El programa busca alternativas en cada tramo entre puntos fijos y verifica la ruta completa, con un máximo de diez repetidores. Se puede previsualizar un candidato en mapa y perfil, aplicarlo o deshacerlo.

El modo automático calcula la frontera de Pareto con perfiles efectivos por salto si hay cobertura del terreno local. Si falla ese cálculo, se indica el alcance acotado de la búsqueda alternativa. La exploración lateral solo se ejecuta en automático y sin sitios fijos. Elegir un algoritmo explícito permite buscar sobre la línea de cada tramo incluso con cobertura local.

Con el servidor de desarrollo activo, Python, Playwright y Chromium instalados, ejecutar `python scripts/check-reoptimization.py`. La prueba verifica a 1360 y 390 píxeles los controles, los algoritmos, la conservación de un repetidor y la recuperación de un enlace de 14 km en La Libertad al pasar de 5,8 a 11 GHz.

En el navegador se verificaron el cambio de 5,8 a 2,4 GHz en el caso de Arequipa, la aplicación y el deshacer en escritorio y móvil, la reducción de 180 a 40 m de mástil, y la vuelta al enlace directo al cambiar de URL en la misma pestaña.
