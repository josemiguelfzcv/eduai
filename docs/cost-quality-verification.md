# Verificación del paquete 0048

Fecha: 3 de diciembre de 2026. Base: árbol `9f9cfb90f718cdbf5e352b0407b8f75c384602b4`, equivalente a los parches
0001–0047. Rama de implementación: `cost-quality-package`.

## Resultado final

| Gate | Resultado observado |
| --- | --- |
| `npm run typecheck` | Aprobado. |
| `npm run lint` | Aprobado. |
| `npm test`: lógica y servidor | 935 pruebas aprobadas, 0 fallos, 0 canceladas. |
| `npm test`: interfaz | 131 pruebas aprobadas, 0 fallos, 0 canceladas. |
| `npm run test:db` | 149 pruebas aprobadas sobre PostgreSQL 17 local desechable con autenticación SCRAM; 0 fallos, 0 omitidas. |
| `npm run build` | Aprobado con Next 16.4.6, incluida comprobación TypeScript y prerender. |
| `npm run check:bundle` | 127 archivos del cliente comprobados; ninguno contiene los valores de las 12 credenciales ficticias de CI. |
| `git diff --check` | Sin errores de whitespace. |

Total ejecutado: **1.215 pruebas**. Las suites de DB no se ejecutan dentro de `npm test` sin `TEST_DATABASE_URL`;
se ejecutaron por separado en el gate de PostgreSQL y no están contadas dos veces.

## Evidencia de aceptación

| Riesgo | Prueba y resultado |
| --- | --- |
| Dos solicitudes pagan la misma sección | Solicitudes simultáneas comparten una invocación, contenido y registro de consumo. |
| Profundidad distinta durante una carrera | Una revisión nueva relee el resultado ya guardado: dos jobs pueden completarse con una sola invocación y una sección canónica. |
| Pérdida del navegador | La tarea solicitada termina, se guarda y se reutiliza al reabrir; no genera la unidad siguiente. |
| Fallo SQL después del modelo | Un trigger local hace fallar la persistencia. Al retirarlo, plan y sección se guardan desde el checkpoint sin otra invocación. |
| Lease vencida durante una escritura | La escritura pública mantiene el lock del job en su transacción; otro claim no puede adelantarse. Un fence antiguo o nulo no autoriza escrituras. |
| Proveedor incierto y fallback sin configuración | El resultado sigue `unknown`; una recarga no inicia otra llamada. La reserva de costo desconocido permanece separada del gasto conocido. |
| Mapa parcialmente guardado | La guardia de escritura bloquea nueva ejecución, incluso si cambia la revisión de fuente. Un checkpoint `verified` sí se recupera sin llamar al modelo. |
| Identidad de consumo | Jobs, intentos e invocaciones quedan separados; propietario y destino se validan antes de reservar. |
| Conciliación duplicada | Una misma clave no vuelve a cargar el costo; una corrección ajusta la diferencia en el día original, con precisión de seis decimales. |
| Configuración privada incompleta | Flags explícitos sin conexión privada fallan antes de llamar al proveedor. |
| Historial antiguo desplaza evidencia reciente | Paginación conserva más de 5.000 respuestas, habilidades/fuentes extensas y preguntas pertinentes; el chat muestra las últimas 200 en orden cronológico. |
| Pérdida de contexto por la optimización | La misma sección comparte su lectura de evidencia. El snapshot del trabajo conserva el estado original durante una recuperación. |
| Cambio accidental de enseñanza por caché | El valor por defecto y `none` conservan las solicitudes históricas salvo las opciones de caché; `implicit` sigue disponible explícitamente. |

Archivos de prueba principales:

- `tests/db/generation-jobs.test.ts`
- `tests/db/generation-persistence.test.ts`
- `tests/db/lesson-generation-work.test.ts`
- `tests/db/material-map-jobs.test.ts`
- `tests/db/usage-attempts.test.ts`
- `tests/generation-jobs.test.ts`
- `tests/usage-attempts.test.ts`
- `tests/memory-history.test.ts`
- `tests/prompt-cache.test.ts`, `tests/prompt-cache-layout.test.ts`
- Regresiones existentes de secciones, truncamiento, adaptación, routing, autonomía, seguridad, roles e interfaz.

## Método y límites

Los proveedores se simularon. Jobs, reservas, conciliaciones, permisos y persistencia de planes/secciones se
ejecutaron contra PostgreSQL con las migraciones completas. Las pruebas del mapa inyectan sus límites de
proveedor y escritura para observar cuándo se autoriza una operación; su coordinación y checkpoints usan SQL real.

La compilación y el escaneo del cliente utilizaron únicamente los valores SENTINEL ficticios de
`.github/workflows/ci.yml`. Las dependencias fueron las mismas del lockfile; no se modificaron manifests ni la
configuración de compilación. La copia local de dependencias sustituyó un symlink incompatible con Turbopack.

La primera ejecución global detectó expectativas de pruebas anteriores al nuevo default de caché y a una migración
que solo agrega funciones, además de mensajes de fixture sin `user_id`. Se actualizaron conservando las exigencias
de detección de esquema, atribución y escalado a Sol. Las pruebas de contraseña se ejecutaron finalmente con SCRAM,
en lugar de la autenticación `trust` del entorno temporal inicial. Todos los gates finales indicados arriba pasaron.

No se hicieron llamadas pagadas ni migraciones o despliegues remotos. No se midió una factura de producción ni se
ejecutó un ensayo de aprendizaje con alumnos. Estos resultados prueban los contratos técnicos del paquete; la
calidad pedagógica y la economía reales deben comprobarse en la validación de staging descrita en
`docs/cost-quality-package.md`.
