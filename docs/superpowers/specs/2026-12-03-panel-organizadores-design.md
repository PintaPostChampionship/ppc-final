# Panel de organizadores — diseño

Estado: **borrador, pendiente de aprobación**. Nada construido.

## Para qué
Que otras personas puedan gestionar torneos desde la web sin depender de que Javier toque la base de datos. Ejemplo real: un jugador se inscribió en Calibraciones Mujeres en vez de Hombres.

## Quién es organizador
- Alguien con control total del panel, sobre todos los torneos, **sin cambiar su `profiles.role`**. El resto de la app lo trata como hoy.
- Los `admin` son organizadores automáticamente. Solo los `admin` editan la lista.
- Los capitanes mantienen lo que hacen hoy.
- Lista inicial (propuesta): los dos perfiles de `DASHBOARD_ALLOWED_IDS`.

## Enfoques considerados
| Enfoque | A favor | En contra |
|---|---|---|
| **Funciones en la BD (elegido)** | Reglas y registro en un solo lugar; no se abren las tablas | Más SQL al inicio |
| Ampliar políticas RLS | Rápido | Reglas solo en la pantalla; un error rompe datos |
| API en Vercel con clave de servicio | Flexible | Otra capa y una clave muy poderosa |

## Base de datos
- Tabla `organizers` (`profile_id`, `added_by`, `created_at`).
- Tabla `admin_audit_log` (quién, cuándo, acción, datos antes y después). Guarda copia de toda fila quitada.
- `is_organizer()`: verdadero si es admin o está en `organizers`; nunca para invitados.
- Una función por acción, `SECURITY DEFINER`, con `search_path` fijo, `EXECUTE` revocado a `anon`, verificación de `is_organizer()` y registro. Todo en una transacción.
- RLS activo en las tablas nuevas, sin escritura directa. Las políticas de las tablas actuales no cambian (salvo el punto "A decidir").

## Pantalla
Pestaña **Gestión** en Dashboard Admin, visible solo para organizadores. En su propio componente, fuera de `App.tsx` y de `AdminDashboard.tsx`. Pensada para móvil. Toda acción muestra un resumen y pide confirmación; los errores de la BD se muestran (hoy algunos fallan en silencio).

Secciones: Torneos · Jugadores · Llaves · Organizadores.

## Etapas
Cada una se prueba y publica por separado.

### 1. Permisos y jugadores
- Inscribir a un jugador con cuenta en un torneo y división.
- Mover de división (mismo torneo o torneo hermano, como Calibraciones Hombres/Mujeres).
- Quitar, retirar y reactivar.
- Administrar la lista de organizadores.

Reglas:
- Con partidos **jugados** (o en vivo) en la inscripción: no se mueve ni se quita; solo se retira.
- Con partidos solo pendientes o agendados: se listan y, al confirmar, se borran (quedan en el registro).
- Capacidad superada: aviso, no bloqueo.
- Ya inscrito en destino: error claro.

### 2. Torneos y divisiones
- Crear y editar: nombre, temporada, formato (`league` / `knockout`), fechas de inicio, fin de liga y fin, orden, estado.
- Estados: `draft` (nuevo; no aparece en la home), `upcoming`, `active`, `finished`. Hay que verificar que `draft` quede oculto en todas las listas.
- Divisiones: nombre, color, cupos, ascensos directos, playoff de ascenso, playoff de descenso, descensos directos, capitán.
- "Copiar de la edición anterior" para no escribir todo de nuevo.
- Ligas: botón opcional para generar partidos de una división (usa `generate_division_fixture`).
- No se borran torneos. Una división solo se borra si no tiene inscritos ni partidos.
- Aviso al nombrar: calibraciones, Salón de la Fama y dashboard dependen del nombre (`PPC Edición N`, `WPPC Edición N`, `Calibraciones…`).

### 3. Llaves knockout
- Armar la primera ronda (tamaño de cuadro, asignación manual o sorteo).
- Cambiar o intercambiar jugadores en cruces no jugados.
- Un cruce jugado no se modifica, ni uno cuyo ganador ya avanzó a un partido jugado.

## A decidir
Hoy un jugador puede cambiar la división de su propia inscripción (política `update_own_registration`). Propuesta: cerrarlo en la etapa 1 con un control que impida cambiar torneo o división salvo organizadores. Antes hay que comprobar que la app no lo use.

## No incluye
Crear cuentas de jugadores, editar resultados (ya existe para admin), pagos, notificaciones.

Ideas para después: abrir y cerrar inscripciones desde el panel (reemplaza páginas como la de Forest Cup), ocultar torneos sin editar código, publicar fechas de finales, ver el registro de cambios en pantalla.

## Restricciones y seguridad
- El SQL de cada etapa se muestra antes de ejecutarlo, con su rollback; sin `DROP` de datos existentes.
- Pruebas con cuenta de organizador, jugador normal e invitado.
- Sin commit, push ni deploy sin que Javier lo pida.

## A criterio de quien construye
Nombres de funciones, distribución visual de cada sección y textos de confirmación.
