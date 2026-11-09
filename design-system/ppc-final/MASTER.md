# PPC (ppctennis) — Design System (MASTER)

> Fuente de verdad visual de la web del PPC. Fija la identidad para que no diverja.
> NOTA: ppc-final NO usa tokens @theme en index.css; usa clases Tailwind directas.
> Esta paleta refleja el uso real (verde esmeralda) + divisiones + Live Scoreboard.

## Identidad
- **Producto**: web oficial del Pinta Post Championship, liga de tenis amateur en Londres. Cercano, deportivo, con tradición (pintas 🍺).
- **Principal**: verde esmeralda (emerald-600 → 800).
- **Fondo**: gradientes suaves de emerald-50 a gray-100.

## Colores — marca
| Rol | Tailwind | Hex aprox |
|-----|----------|-----------|
| Primary | emerald-600 | `#059669` |
| Primary oscuro | emerald-700/800 | `#047857` / `#065f46` |
| Primary claro (fondo) | emerald-50 | `#ecfdf5` |

## Colores por división (semánticos — definidos en DB `divisions.color`)
| División | Hex |
|----------|-----|
| Cobre | `#a16207` |
| Plata | `#6b7280` |
| Oro | `#ca8a04` |
> Cada división trae su color de la base de datos. Respetarlo, no hardcodear otro.

## Live Scoreboard / Overlay (sub-identidad oscura)
- Fondo oscuro verdoso: `#1a3a2a` → `#163320`.
- Acentos amarillo-lima.
- Temas de overlay configurables (broadcast, forest, oro, plata, bronce, wppc) vía `live_score_state.theme`.

## Tipografía
- Sistema / Tailwind por defecto. Sin fuente custom.

## Forma y efectos
- Animaciones CSS: `animate-blob`, `animate-confetti`, `stagger-children`, `card-hover`, `animate-slide-up`, `animate-fade-in`, `animate-scale-in`.
- Sticky header con backdrop-blur.

## Reglas para no diverger
- Acento de marca = emerald. No introducir azul/violeta como primario.
- Colores de división SIEMPRE desde `divisions.color` (DB), no inventados.
- El look oscuro es EXCLUSIVO del Live Scoreboard/Overlay; el resto de la app es claro (emerald/gris).
- Mantener el set de animaciones existente; no duplicar con nombres nuevos.

## Propuestas (opcional, a discutir — NO aplicado)
- Como App.tsx es monolítico y usa clases sueltas, convendría extraer un bloque `@theme`/`:root` con `--color-primary` (emerald), semánticos y radios, para centralizar y frenar divergencia. Es el proyecto con mayor riesgo de mezclar estilos por su tamaño.
- Dark mode global (roadmap): el Live Scoreboard ya da la pauta de tonos verdosos oscuros.
