# Lyceo: paquete inicial de costos y calidad (0048)

Implementación del paquete aprobado el 3 de diciembre de 2026: caché A, generación compartida y recuperable,
contabilidad de invocaciones y memoria pedagógica actualizada. Este documento describe código y pruebas; no
certifica un despliegue ni una reducción observada de la factura.

## Base y alcance

La base de este cambio es el código completo hasta el parche 0047, con árbol Git
`9f9cfb90f718cdbf5e352b0407b8f75c384602b4`. Se reconstruyó sobre el repositorio `josemiguelfzcv/eduai`;
el commit local equivalente es `be25ac7d8473547b4448867e1c4dc02c12ba620e`. El commit remoto observado durante
la auditoría era `6f6b7ee5cd904b9b29cd482b0d6e2ca611b3fbd7`, anterior a esos parches. Aplicar 0048 sobre la base
0047, no directamente sobre ese remoto antiguo. No es necesario que el hash del commit local sea igual si el árbol coincide.

El paquete mantiene las rutas de modelos existentes, el modelo Sol en las tareas v2 que ya lo usan, la profundidad,
las instrucciones docentes, los límites de salida, las comprobaciones y las reescrituras. Los cambios de memoria
son deliberados: las observaciones recientes vuelven a formar parte del contexto sin perder evidencia antigua.

| Área | Comportamiento del paquete | Activación |
| --- | --- | --- |
| Caché A | El valor por defecto de `LYCEO_LESSON_CACHE` es `none`. Mismas solicitudes docentes, sin escrituras implícitas de caché en el plan y las secciones v2. | Código; se recomienda fijar `none` explícitamente. |
| Plan y secciones | Reserva antes del proveedor, snapshot fijo, exclusión entre revisiones de la misma unidad, resultado compartido, checkpoints y persistencia con fence en una transacción. | Migraciones 0011 y 0013; `LYCEO_GENERATION_JOBS=on`. |
| Mapa de habilidades | Misma propuesta y comprobaciones, checkpoint de ideas verificadas y recuperación sin repetir esa generación. Una escritura multifila incierta requiere revisión. | Migración 0011; mismo flag. |
| Consumo | Identidad por invocación; material, lesson, sección, job e intento cuando corresponden; IDs del proveedor cuando están disponibles. | Migraciones 0011 y 0012; `LYCEO_USAGE_ATTEMPTS=1`. |
| Costo desconocido | Costo `NULL`, reserva presupuestaria separada, conciliación privada e idempotente. | Migración 0012; flag para usar las funciones atribuidas. |
| Memoria | Paginación de evidencia completa por alumno y curso; selección de preguntas pertinentes; últimos 200 mensajes visibles en orden cronológico. Una misma sección reutiliza su lectura de evidencia. | Código. |

No se incluyen en esta etapa la caché B como valor por defecto, Batch, preparación anticipada, modelos más baratos,
prompts compactados, co-generación de preguntas o una nueva política de dominio. La identidad definitiva de los
Quick Checks por unidad pertenece a la siguiente etapa: su flujo actual conserva la atribución por `studySessionId`,
pero aún no usa los nuevos jobs. El audio conserva su flujo y caché existentes.

## Contrato de generación

La identidad durable incluye alumno, material, lesson cuando existe, operación, versión de fuente, versión de
plan/configuración y unidad. Un bloqueo adicional serializa la misma unidad aunque cambie la revisión: modificar
la profundidad durante una generación activa no autoriza otra llamada simultánea.

El primer propietario guarda los argumentos docentes. Una recuperación segura usa esos argumentos y el checkpoint
guardado. El estado actualizado del alumno se toma al comenzar otra unidad; una recarga no cambia el trabajo en curso.

| Estado o interrupción | Acción |
| --- | --- |
| Otro propietario activo | Esperar el mismo resultado. Al agotar la espera, informar que el trabajo continúa. |
| Resultado completado | Reutilizar el resultado. Volver a comprobar el contenido público antes de iniciar una nueva revisión. |
| Lease vencida antes de llamar al proveedor | Recuperar el mismo trabajo con un token y fence nuevos. |
| Respuesta completa en checkpoint | Volver a comprobarla o persistirla sin repetir su llamada al modelo. |
| Proveedor iniciado y respuesta incierta | Estado `unknown`; bloquear reintentos automáticos, también desde otra revisión. |
| Fallo previo al proveedor | Reintento seguro cuando se corrija configuración, presupuesto o almacenamiento. |
| Primer proveedor incierto y fallback rechazado | Conservar `unknown`; el último error no borra la incertidumbre del primer intento. |
| Escritura de mapa interrumpida | Conservar la guardia de revisión hasta reconciliar esa escritura. |

El plan y la sección se guardan mediante funciones privadas que comprueban propietario, lease y fence y escriben
la fila pública dentro de la misma transacción. Una inserción de plan devuelve la fila canónica si ya existía. Una
sección completa no se sustituye por otra variante; la respuesta usa el contenido canónico guardado. Un trabajador
antiguo no puede usar su fence para escribir después de que otro haya adquirido el trabajo.

El mapa aún usa una persistencia de varias operaciones. Sus checkpoints distinguen `verified`, `persisting` y
`persisted`. Antes de la primera mutación se fija `retrySafe:false`; solo se limpia al confirmar la escritura completa.
Si el proceso desaparece a mitad de esa fase, no hay recuperación automática que pueda solaparse con la escritura vieja.

### Cerrar la página

Con jobs activados, la sección solicitada puede terminar y guardarse después de la desconexión. La ruta registra la
promesa con `after()` de Next. No se genera la siguiente unidad por anticipado. El mecanismo depende de la vida
del proceso y del tiempo máximo de ejecución: no es una cola de trabajadores independiente ni garantiza terminar
si la plataforma mata el proceso. Los checkpoints y la clasificación de incertidumbre cubren esa interrupción.

La pérdida de lease cancela la señal del trabajo. Planes, secciones y mapas la transmiten al proveedor y la comprueban
antes de iniciar fallbacks o reintentos. Cancelar una solicitud no demuestra que el proveedor no la haya facturado.

## Activación por entorno

No se ejecutaron migraciones remotas ni se modificaron variables de despliegue al preparar este paquete.

1. Aplicar el cambio sobre la base 0047 y revisar las tres migraciones nuevas. Mantener los dos flags nuevos apagados
   durante la instalación de código y esquema.
2. En staging, usar el flujo existente del repositorio para aplicar las migraciones en orden:
   `0011_generation_jobs.sql`, `0012_usage_attempts.sql`, `0013_generation_persistence.sql`.
   El script existente `npm run db:migrate:staging` requiere `STAGING_DATABASE_URL` y `PRODUCTION_SUPABASE_REF`;
   esas credenciales se gestionan fuera del repositorio. No sustituirlas por una conexión de producción.
3. Verificar que `LYCEO_SERVER_DATABASE_URL` usa el rol privado autorizado y el mismo proyecto que la aplicación.
   No introducir claves o conexiones privadas con prefijo `NEXT_PUBLIC_`.
4. Fijar la configuración del paquete:

   ```dotenv
   LYCEO_LESSON_CACHE=none
   LYCEO_USAGE_ATTEMPTS=1
   LYCEO_GENERATION_JOBS=on
   ```

5. Conservar la configuración docente aprobada del entorno: routing, Sol, profundidad, adaptación y figuras.
   Este paquete no presupone que el entorno real tenga `LYCEO_AI_ROUTING=v2`; comprobarlo antes de atribuirle
   el comportamiento o el ahorro de A. No cambiar de modelo para superar una prueba de costos.
6. Validar en staging una generación normal, dos pestañas sobre la misma unidad, recarga, recuperación desde
   checkpoint y un fallo incierto simulado. Revisar una muestra de contenido y conciliar sus consumos con evidencia
   del proveedor. Esa validación real implica llamadas pagadas y no se ejecutó en la preparación local.
7. Activar en producción únicamente mediante el procedimiento de despliegue del proyecto una vez verificado staging.

El flag de jobs activado sin conexión privada falla antes de la llamada pagada. El flag de contabilidad atribuido
activado sin esa conexión también falla antes de llamar. Con los flags apagados siguen disponibles las funciones
anteriores para el despliegue gradual. La migración 0012 mejora además la liquidación de costo desconocido del
esquema existente; no convierte los datos históricos en consumos conocidos ni inventa cargos retroactivos.

### Reversión

`LYCEO_LESSON_CACHE=implicit` restaura explícitamente la política histórica de caché. Para revertir los jobs, detener
primero la entrada de nuevas generaciones, dejar terminar los trabajos activos y revisar los `unknown`. Desactivar
la protección como forma de saltarse un trabajo incierto puede volver a gastar: no es una recuperación segura.
Los trabajadores que ya tienen una lease todavía pueden finalizarla después de apagar el flag.

No eliminar tablas, checkpoints o conciliaciones para revertir la aplicación. Los cambios de esquema son aditivos
y los registros sirven para reconciliar trabajo anterior. Apagar `LYCEO_USAGE_ATTEMPTS` cambia la firma usada por
la aplicación; no revierte las reglas de liquidación segura que ya instaló 0012.

## Operación y conciliación

Los jobs, snapshots y conciliaciones son privados. El navegador no recibe prompts congelados, respuestas del
alumno, tokens de lease ni una API pública para liberar trabajos. El borrado de material/cuenta elimina los snapshots
por las relaciones de borrado del esquema.

Una consulta operativa autorizada puede seleccionar solo metadatos, sin contenido del alumno:

```sql
select id, user_id, material_id, lesson_id, task, unit_id, status,
       fence, provider_in_flight, retry_requires_review, updated_at
from private.generation_jobs
where status = 'unknown'
order by updated_at;

select id, task, model, job_id, job_attempt_id, attempt_id,
       provider_request_id, provider_response_id, cost_usd, budget_reserved_usd, day
from private.ai_usage
where accounting_version = 2 and cost_usd is null
order by created_at;
```

`resolveUnknownGenerationJob` y `reconcileUsage` son operaciones de servidor, no rutas públicas. La resolución de
un job requiere propietario, ID, fence vigente, acción y razón. Para `completed`, el resultado debe tener exactamente
la forma que espera esa operación y el contenido público debe estar reconciliado. Para `retry-confirmed`, comprobar
que el trabajador anterior terminó y que la escritura/proveedor inciertos fueron revisados. Si existe un checkpoint
conocido, conservarlo: el reintento puede persistirlo sin llamar de nuevo al modelo. Una escritura de mapa parcial
necesita revisar sus filas antes de permitir continuar.

En particular, `retry-confirmed` por sí solo no transforma un checkpoint de mapa `persisting` en una escritura
segura. Reparar o completar sus filas, confirmar el marcador público de material mapeado y resolver el job como
`completed` con su resultado canónico. El flujo conserva ese bloqueo deliberadamente; no borra la evidencia de
una escritura parcial para intentar de nuevo a ciegas.

La conciliación contable es independiente: confirmar el importe mediante evidencia del proveedor y llamar a
`reconcileUsage` con `userId`, `reservationId`, `costUsd`, `reconciliationKey` y `ok`. Puede incluir tokens e IDs del
proveedor disponibles. Una misma clave e importe es idempotente; una nueva clave permite corregir un importe
anterior ajustando la diferencia, sin cargarlo por segunda vez. Los importes se normalizan a seis decimales y el
ajuste corresponde al día original del consumo. No inferir costo cero de un error o una respuesta perdida.

No se ha añadido una tarea automática que resuelva esos casos ni una consola de soporte. Necesitan un operador
con acceso privado y evidencia suficiente. Una respuesta completa con costo conocido y una reserva preventiva
son datos distintos; una estimación no debe presentarse como factura conciliada.

## Qué medir después de activar

- Costo por lecture correcta y por sesión completa, incluyendo reescrituras, fallbacks, preguntas y ayuda.
- Invocaciones por job y por intento, recuperaciones desde checkpoint y solicitudes concurrentes compartidas.
- Consumo conocido, reservas pendientes y antigüedad de los casos por reconciliar.
- Tiempo hasta la primera unidad y hasta la siguiente; fallos visibles y recuperación.
- Exactitud, cobertura, continuidad, uso de evidencia reciente y problemas nuevos resueltos sin ayuda.

Cada `attemptId` identifica una invocación observada por los wrappers. El SDK puede realizar reintentos HTTP internos
que no expone como invocaciones separadas: no usar este contador como una prueba de facturación única del proveedor.

La propuesta económica calculaba para A un 7,81 % de reducción al repricing del benchmark histórico
($0,234679 a $0,216344 por lecture equivalente). Ese cálculo no mide el ahorro de esta implementación en producción.
El ahorro por duplicados y recuperación depende de su incidencia real; no se suma un porcentaje supuesto al de A.

## Verificación reproducible

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run test:db
npm run build
npm run check:bundle
git diff --check
```

`test:db` requiere `TEST_DATABASE_URL` hacia un Postgres local desechable y crea sus propias bases con las
migraciones completas. No debe apuntar a datos de estudiantes. Las pruebas nuevas usan proveedores simulados;
no necesitan llamadas pagadas para verificar concurrencia, persistencia, contabilidad o equivalencia de solicitudes.
La comprobación del bundle usa las credenciales ficticias del flujo CI.

Los casos nuevos cubren reservas simultáneas, revisiones competidoras, lease/fence antiguos, recuperación de respuesta,
desconexión, fallback incierto, atomicidad de persistencia, permisos, conciliación y evidencia histórica larga.
Estas pruebas verifican contratos de ingeniería. La afirmación de que Lyceo enseña mejor que un tutor especializado
requiere las evaluaciones de contenido y aprendizaje descritas en la propuesta; no se deduce de que la suite pase.
