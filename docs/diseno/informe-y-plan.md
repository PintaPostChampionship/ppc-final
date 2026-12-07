# Rediseño de la web PPC: informe y plan (2026-12-06)

Estado: solo análisis. No se ha cambiado código. Muestra visual: `docs/diseno/muestra.html`.

## Decisiones tomadas
- Dirección: verde Court (`#146c54`, acento lima `#d7f25a`), cabecera oscura (`#0e1f1a`) y contenido claro (`#eef3ef`). Es la variante «intermedia» de la muestra.
- Fuentes: Inter (texto) y Chakra Petch (títulos y números).
- Estructura nueva (agrupar datos, un solo acento) aprobada en la muestra, no solo el color.
- Pendiente de decidir: ofrecer 1 o 3 colores (Verde, Azul `#1d4ed8`, Café `#a8451f`). Se decide antes de empezar el código; si se quiere, la base se construye con variables.
- Pantallas oscuras (marcador en vivo, finales): al final; poco uso.

## Inventario medido (src/)
- 28.488 líneas en total; `App.tsx` 12.870. Siguen: CourtFinder 1.480, MatchAnalytics 1.165, AdminDashboard 1.162, BracketView 1.093, LiveScoreboard 964.
- Colores de Tailwind (usos): gray 1381, emerald 478, green 188, amber 176, red 164, slate 137, blue 97, yellow 58, rose 54, purple 46, resto <35.
  - emerald + green (666 usos) son el color de marca: se pueden redefinir en `tailwind.config.js` y cambiar toda la web sin editar cada línea.
  - amber, red, yellow, rose son estados (aviso, error): se quedan.
  - blue, purple, orange, etc. se usan sobre todo como colores de números en tarjetas: se unifican en la fase de componentes.
- Colores hex sueltos: pocos y concentrados. Los más repetidos (`#fbbf24`, `#f472b6`, `#4ade80`, `#cd7f32`) son de la tarjeta de jugador y del marcador.
- `style={{}}` en línea: `PlayerShowcaseCard` 37, `MatchAnalytics` 6, `AdminDashboard` 6, `App.tsx` 5, el resto ≤2. Casi todo está en una sola tarjeta.
- Tamaños de letra fijos en píxeles: `text-[10px]` 69, `[11px]` 55, `[9px]` 27, `[13px]` 11, `[8px]` 3 (165 usos, 154 por debajo de 12 px).
- `tailwind.config.js` sin tema propio y sin CSS global (`@tailwind` y nada más): no hay nada que desmontar.
- Una sola familia tipográfica (la del sistema). Se cargan 4 fuentes decorativas desde Google que solo usa la tarjeta de jugador.

## Auditoría de contraste (hoy, en la web local, con sesión iniciada)
Método: script que calcula contraste de cada texto visible contra su fondo; no cuenta textos sobre foto o degradado.

| Pantalla | Textos | Fallan | Observación |
|---|---|---|---|
| Inicio | 71 | 0 (33 sin medir: sobre foto/degradado) | tamaños: 9 px ×2, 10 px ×1 |
| Torneo (PPC Edición 6) | 632 | 7 | 9 textos menores a 12 px; 280 textos de 13 px |

Fallos reales encontrados en Torneo:
- Texto blanco sobre `emerald-600` (`#059669`): 3,77 a 1 (mínimo 4,5). Afecta botones primarios y pestañas activas, en toda la web.
- Texto `emerald-600` sobre blanco («🎾 Iniciar en vivo»): 3,77 a 1.
- Texto `green-600` (`#16a34a`) sobre blanco («← Volver a torneos»): 3,3 a 1.
Con el verde Court `#146c54` el blanco sobre botón da 6,4 a 1: pasa. Cambiar la paleta corrige estos fallos sin tocar cada pantalla.

## Plan de ejecución (nada aplicado)
Trabajar en una rama (no en `main`: el push a `main` despliega a ppctennis) y revisar con vista previa.

0. Preparación (hecha en parte): inventario y contraste de hoy (este documento). Falta: capturas de referencia de ~16 pantallas.
1. Base: paleta de marca como variables (Tailwind `emerald` y `green` → verde Court), fuentes propias en la web (sin Google), escala de tamaños (mínimo 12 px), un tamaño de esquina, theme-color y manifest.
2. Componentes compartidos: botón, tarjeta, número destacado, filtro, título, cabecera.
3. Pantallas en 3 o 4 tandas: Inicio y torneos; división y partidos; perfil y Salón de la Fama; resto.
4. Selector de apariencia (si se quiere): columna en `profiles`, copia en el navegador.

Verificación en cada tanda: tests y build; contraste con el mismo script; capturas antes y después con Chrome conectado; skills `ui-ux-pro-max` y `impeccable` (y `design-taste-frontend` solo para el Inicio).

## Riesgos y pendientes
- Logo de WPPC (`public/wppc-logo-transparente.png`) trae un resplandor oscuro dentro de la imagen, no es transparente. Regenerar o recortar en círculo.
- Las insignias de división (Oro, Diamante) tienen contorno negro: añadir fondo suave en fondos oscuros.
- Colores de división vienen de la base de datos; Plata/Hierro (grises) y Bronce/Cobre (cafés) son los más delicados en un tema café.
- La medición en vistas con foto o degradado necesita revisión visual.
- La ventana del navegador conectado no pasó a modo celular (el viewport sigue en escritorio); las capturas en 390 px se harán con otra técnica.

## Dónde habrá que ajustar (análisis del código, sin capturas)
Contrastes calculados (mínimo 4,5 a 1 para texto normal, 3 a 1 para texto grande y elementos de interfaz):

| Combinación | Contraste | Usos en el código |
|---|---|---|
| Blanco sobre `emerald-600` | 3,77 (falla) | `bg-emerald-600` ×55 (botones, pestañas) |
| Blanco sobre `green-600` | 3,30 (falla) | `bg-green-600` ×27 |
| Blanco sobre `emerald-500` | 2,54 (falla) | `bg-emerald-500` ×15 |
| Texto `emerald-600` sobre blanco | 3,77 (falla) | `text-emerald-600` ×41 |
| Texto `green-600` sobre blanco | 3,30 (falla) | `text-green-600` ×27 |
| `gray-400` sobre blanco | 2,54 (falla) | `text-gray-400` ×64 |
| `gray-300` sobre blanco | 1,47 (falla) | `text-gray-300` ×10 |
| `amber-500` sobre blanco | 2,15 (falla) | `text-amber-500` ×3 |
| `gray-500` sobre blanco | 4,83 (pasa) | `text-gray-500` ×297 |
| Blanco sobre verde Court `#146c54` | 6,36 (pasa) | reemplaza a los 4 primeros |
| Lima `#d7f25a` sobre Court | 5,07 (pasa); sobre cabecera oscura 13,6 | acento |

Qué se arregla solo al cambiar la paleta: las 5 primeras filas (verde de marca, ~165 usos).
Qué requiere un ajuste aparte: `text-gray-400` ×64 y `text-gray-300` ×10 (subirlos a `gray-500`/`gray-600`, mecánico), `text-amber-500` ×3 (a `amber-700`).

Por archivo (dónde se concentra el trabajo):
- `App.tsx`: 40 fondos verdes y 23 textos gris claro. El grueso.
- `CourtFinder.tsx`: 11 fondos verdes y 14 textos gris claro.
- `AdminDashboard.tsx` 8, `BracketView.tsx` 6, `LiveScoreboard.tsx` 4 fondos verdes (9 textos gris claro) y `LiveScoreDisplay.tsx` 9 textos gris claro: lo del marcador se deja para el final.
- Gradiente de fondo verde (`from-green-500 via-emerald-600 to-lime-700`): 12 pantallas. Es el fondo de «Actual». Con el estilo nuevo pasa a fondo claro, así que esas 12 pantallas necesitan revisión de estructura, no solo de color.

Colores de división (vienen de la base de datos) sobre la cabecera oscura `#0e1f1a`:
- Hierro `#4b5563`: 2,26 (falla incluso como elemento gráfico). Bronce `#b45309`: 3,40 (justo). Plata `#9ca3af` sobre fondo claro: 2,26.
- Solución: no usarlos como texto ni como línea fina sobre fondos con poco contraste; usarlos como etiqueta con fondo propio y texto blanco u oscuro (la insignia). Cada división tiene su insignia (`ppc-hierro.png`, etc.).

Otros puntos:
- Barra del navegador del celular y manifest: `#16a34a` en `index.html` (2 veces) y `site.webmanifest`. Cambiarlos al verde Court (o a la cabecera oscura `#0e1f1a`).
- Anchos fijos: casi no hay (`w-[1400px]` ×1 en un solo lugar), así que no hay riesgo grande de desbordes en celular.
- Texto blanco con transparencia (`text-white/NN`): 98 usos, casi todos sobre la foto o el degradado verde; hay que revisarlos cuando cambie el fondo.
