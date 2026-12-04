# Contrato de adquisición CAM5 Gateway v1.2

Este contrato es idéntico para una fuente de datos simulada y para un CAM5 físico. El backend no recibe ni necesita una marca que identifique el origen como simulación.

## Conexión

- API productiva: `https://core.hoitlive.com/api/v1` (mientras el dominio no esté activo: `https://cam5v2.vercel.app/api/v1`)
- Configuración: `GET /gateway/config`
- Ingestión: `POST /gateway/ingest`
- Heartbeat: `POST /gateway/heartbeat`
- Transporte: HTTPS con TLS válido.
- Autenticación: `Authorization: Bearer <token-del-gateway>`.
- Contenido: `Content-Type: application/json`.
- Tamaño máximo por solicitud: 256 KiB.
- Un lote representa una lectura de un rango Modbus de un solo controlador.

El token identifica al gateway y no debe guardarse en el repositorio. Se recomienda almacenarlo como variable de entorno `CAM5_GATEWAY_TOKEN`, con permisos de lectura limitados al servicio.

La credencial se administra en **Administración → Provisionamiento** dentro de HoitLive Core. El portal muestra el token completo una sola vez y permite descargar un archivo `.env` listo para instalar, rotarlo o revocarlo. La base de datos conserva únicamente su hash, prefijo, vigencia y trazabilidad de uso.

El gateway para terreno es [`cam5_gateway.py`](./cam5_gateway.py), con instalación en [`INSTALACION_GATEWAY.md`](./INSTALACION_GATEWAY.md). Para equipos sin Python, como el módulo 4G SIMCom SIM7600SA-H con OpenLinux, existe la versión en C: [`c/README.md`](./c/README.md). [`tools/cam5_modbus_simulator.py`](./tools/cam5_modbus_simulator.py) emula un CAM-5 para probar sin hardware.

Para comprobar el circuito completo con el emisor de referencia incluido:

```bash
export CAM5_GATEWAY_TOKEN='token-entregado-fuera-del-repositorio'
CAM5_RUN_ONCE=1 python3 gateway/examples/cam5_gateway_simulator.py
```

Sin `CAM5_RUN_ONCE=1`, el emisor permanece ejecutándose y respeta los intervalos de la configuración remota.

## Frecuencias separadas

| Operación | Contenido | Frecuencia recomendada |
| --- | --- | ---: |
| Lectura local rápida | Temperatura, ambiente y totales UHF | cada 2 segundos |
| Lectura local de diagnóstico | Estado CAM5, conteos y versiones | cada 10–30 segundos |
| Telemetría operativa persistida | Canales habilitados | cada 1 minuto |
| Fotografía completa de diagnóstico | Registros 418–522 | cada 5 minutos |
| Heartbeat | Estado del proceso gateway | cada 30 segundos |

La lectura Modbus y el almacenamiento en PostgreSQL son procesos independientes. El gateway mantiene en memoria la última lectura de cada registro y envía solamente los canales operativos cada minuto. También envía inmediatamente cuando detecta un cambio de estado de alarma o una recuperación. La fotografía completa de 105 registros se conserva para diagnóstico cada cinco minutos.

El heartbeat actualiza la conectividad sin crear filas históricas. Si Modbus no responde, el gateway debe mantener el heartbeat y enviar inmediatamente un lote con `readings: []` y `poll.error`. Así el portal distingue entre gateway conectado y controlador sin respuesta.

## Formato de ingestión

```json
{
  "schemaVersion": "1.0",
  "trigger": "scheduled",
  "batchKey": "550e8400-e29b-41d4-a716-446655440000:fast:1842",
  "sentAt": "2026-09-05T18:42:16.325Z",
  "gateway": {
    "code": "CAM5-GW-01",
    "bootId": "550e8400-e29b-41d4-a716-446655440000",
    "sequence": 1842,
    "uptimeSeconds": 92841
  },
  "device": {
    "code": "CAM5-CTRL-01",
    "unitId": 1,
    "serialNumber": "CAM5-XXXXXXXX",
    "firmwareVersion": "1.6.0",
    "dataVersion": 16
  },
  "poll": {
    "startedAt": "2026-09-05T18:42:16.201Z",
    "completedAt": "2026-09-05T18:42:16.315Z",
    "expectedRegisters": 2,
    "latencyMs": 114
  },
  "readings": [
    {
      "register": 418,
      "rawValue": 684,
      "recordedAt": "2026-09-05T18:42:16.315Z",
      "sequence": 1842,
      "quality": "good",
      "flags": []
    },
    {
      "register": 419,
      "rawValue": 541,
      "recordedAt": "2026-09-05T18:42:16.315Z",
      "sequence": 1842,
      "quality": "good",
      "flags": []
    }
  ]
}
```

El ejemplo muestra dos registros para que sea legible. En operación, `expectedRegisters` y `readings` deben contener el rango completo entregado por `GET /gateway/config` (por ejemplo, 36 elementos para 418–453).

### Campos obligatorios

- `schemaVersion`: siempre `1.0`.
- `trigger`: `scheduled`, `diagnostic`, `alarm`, `recovery` o `error`. Si se omite, el backend asume `scheduled` y aplica la limitación normal de almacenamiento.
- `batchKey`: identificador único e inmutable del lote, máximo 160 caracteres. Reenviar el mismo lote debe conservar esta clave.
- `sentAt`: hora UTC en que el gateway envía la solicitud.
- `gateway.code`: código configurado en HoitLive Core.
- `gateway.bootId`: UUID nuevo en cada arranque del servicio.
- `gateway.sequence`: contador entero ascendente durante ese arranque.
- `device.code`: código del controlador configurado en el portal.
- `device.unitId`: Unit ID Modbus, inicialmente `1`.
- `poll.startedAt` y `poll.completedAt`: inicio y término de la consulta Modbus en UTC.
- `poll.expectedRegisters`: cantidad de registros que debía entregar ese rango.
- `readings[].register`: dirección nativa CAM5, no la referencia `400xxx`.
- `readings[].rawValue`: palabra Modbus sin escala, entre `0` y `65535`.

`recordedAt` puede omitirse en cada lectura; en ese caso se utiliza `poll.completedAt`. `sequence` también puede omitirse y heredará `gateway.sequence`.

### Calidad

Valores aceptados en `quality`:

- `good`: lectura válida.
- `stale`: lectura recuperada de un buffer o recibida fuera de su ciclo normal.
- `bad`: el gateway sabe que el dato no es confiable.

Banderas aceptadas en `flags`:

- `restart`
- `communication_lost`
- `local_forced`
- `remote_forced`
- `over_range`

El backend reconoce automáticamente `0x8000` y `0xFFFF`, convierte registros `Int16`, aplica la escala del catálogo, valida límites y agrega `over_range` cuando corresponde. Por eso el gateway debe transmitir el valor crudo y no un valor ya escalado.

### Error de Modbus

```json
{
  "schemaVersion": "1.0",
  "batchKey": "550e8400-e29b-41d4-a716-446655440000:error:1843",
  "sentAt": "2026-09-05T18:42:26.325Z",
  "gateway": {
    "code": "CAM5-GW-01",
    "bootId": "550e8400-e29b-41d4-a716-446655440000",
    "sequence": 1843,
    "uptimeSeconds": 92851
  },
  "device": { "code": "CAM5-CTRL-01", "unitId": 1 },
  "poll": {
    "startedAt": "2026-09-05T18:42:23.201Z",
    "completedAt": "2026-09-05T18:42:26.315Z",
    "expectedRegisters": 36,
    "latencyMs": 3114,
    "error": {
      "code": "MODBUS_TIMEOUT",
      "message": "Sin respuesta después de 2 reintentos"
    }
  },
  "readings": []
}
```

### Formato compacto (enlaces 4G)

Si `GET /gateway/config` incluye `capabilities.ingestBlocks: true`, el lote puede reemplazar `readings` por bloques de registros consecutivos:

```json
"blocks": [
  { "start": 418, "raw": [684, 541, 552] },
  { "start": 500, "at": "2026-09-05T18:42:14.100Z", "raw": [1, 0] }
]
```

Equivale a una lectura por registro (`register = start + i`, `rawValue = raw[i]`, `recordedAt = at` o `poll.completedAt`), con `quality: "good"` y sin banderas. No se pueden mezclar `readings` y `blocks` en el mismo lote. Un diagnóstico de 105 registros pasa de ~3,4 KB a ~0,9 KB.

### Envío agrupado

Con `capabilities.ingestBulkMaxBatches` mayor que 1, `POST /gateway/ingest` acepta `{"batches":[lote, lote, …]}` (hasta ese máximo y 256 KiB en total). Responde HTTP `200`:

```json
{ "status": "bulk", "serverTime": "…", "results": [
  { "batchKey": "…", "httpStatus": 202, "status": "accepted", "accepted": 105, "nextUploadInMs": 300000 },
  { "batchKey": "…", "httpStatus": 422, "error": "Registros fuera del mapa del controlador: 999." }
] }
```

Cada resultado sigue las reglas de un lote individual: `200`/`202` se retira de la cola, `400`/`403`/`404`/`413`/`422` no se repite, `429`/`5xx` se reintenta.

### Salud en el heartbeat

Con `capabilities.heartbeatHealth: true`, el cuerpo del heartbeat puede ser `{"health":{…}}` con valores simples (hasta 40 claves): `version`, `uplink` (`wifi`, `4g`, `none`), `csq`, `rat`, `operator`, `lteMonth`, `lteMonthMb`, `devices`, `devicesOk`, `queue`, `uptimeS`, `memFreeKb`, `rootfsPct`, `reboots24h`. El portal guarda el último informe en `gateways.metadata.health` y lo muestra en **Provisionamiento → Equipos en terreno**. Las respuestas de `/api/v1/gateway/*` no llevan cabeceras de seguridad de navegador.

Desde 1.3.0 el gateway agrega `updateState` (`installing`, `installed`, `rolled_back`, `failed`), `updateVersion` y `updateError` con el resultado de la última actualización remota.

### Actualización remota

Si el personal de HOIT asignó al gateway una versión distinta de la que informó, la respuesta del heartbeat incluye:

```json
"update": { "version": "1.3.1", "sha256": "…", "signature": "<Ed25519 en base64>", "size": 1531302, "attempt": "tom0f9" }
```

El gateway descarga el paquete con `GET /api/v1/gateway/update` (su propio token; `application/gzip`), comprueba tamaño, SHA-256 y la firma con la clave pública grabada en el binario y lanza `hoit_update.sh apply`. `attempt` cambia cada vez que se asigna la versión: una versión que falló o se revirtió en el equipo solo se reintenta cuando el personal la vuelve a asignar.

## Respuesta

Un lote nuevo responde HTTP `202`:

```json
{
  "status": "accepted",
  "batchId": "55e57c28-fc66-4e54-8d61-54e25d5d4f25",
  "accepted": 36,
  "operationalReadings": 36,
  "success": true,
  "serverTime": "2026-09-05T18:42:16.411Z",
  "nextUploadInMs": 60000,
  "nextHeartbeatInMs": 30000,
  "nextDiagnosticInMs": 300000
}
```

Reenviar el mismo `batchKey` responde HTTP `200` con `status: "duplicate"`. Si un envío programado llega antes de la frecuencia configurada, responde HTTP `202` con `status: "deferred"`: la conectividad se actualiza, pero no se crean filas históricas. Ambos estados se consideran éxito y el gateway debe retirar el lote de su cola local.

Errores `400`, `403`, `404`, `413` o `422` indican que el lote no debe repetirse sin corregirlo. Errores `429` o `5xx` deben reintentarse con espera exponencial.

## Almacenamiento y reintentos del gateway

- Guardar localmente cada lote antes de enviarlo.
- Eliminarlo solamente después de una respuesta `accepted` o `duplicate`.
- Reintentar fallos de red y respuestas `5xx` después de 2, 5, 15, 30 y 60 segundos.
- Conservar al menos 72 horas; el backend acepta reenvíos de hasta 7 días.
- Mantener el `batchKey`, `recordedAt` y `sequence` originales durante los reintentos.
- No enviar dos solicitudes simultáneas para el mismo controlador.
- Sincronizar el gateway mediante NTP y utilizar siempre UTC.

## Configuración remota

`GET /gateway/config` devuelve los controladores autorizados, host, puerto, Unit ID, rangos, intervalos, tipos, escalas, unidades, códigos de error y políticas de canal. El script debe consultar esta ruta al iniciar y luego cada 15 minutos. Si la consulta falla, debe continuar con la última configuración válida almacenada localmente. Los rangos con `enabled: false` no deben consultarse.

La respuesta incluye la cabecera `ETag`, calculada sobre todo el contenido salvo `serverTime`. Un gateway con enlace de datos limitado puede enviar `If-None-Match: <etag>`: si la configuración no cambió, el portal responde `304` sin cuerpo y el gateway sigue con su copia local. Cada controlador ocupa del orden de 30 KB, así que la consulta condicional evita descargar decenas de MB al mes por 4G.

Desde la versión `1.2`, cada controlador incluye la revisión vigente y la política de envío:

```json
{
  "configuration": {
    "version": 7,
    "checksumSha256": "5a7f…64-caracteres…9c2d",
    "createdAt": "2026-09-06T18:42:16.325Z"
  },
  "uploadPolicy": {
    "normalIntervalMs": 60000,
    "heartbeatIntervalMs": 30000,
    "diagnosticIntervalMs": 300000,
    "immediateOnAlarm": true,
    "immediateOnRecovery": true
  }
}
```

El gateway debe conservar el último `checksumSha256` aplicado. Cuando cambie, reemplaza su configuración local de forma atómica después de validar que todos los rangos, funciones e intervalos sean utilizables. Si todavía no existe una versión, `configuration` será `null` y deberá aplicar igualmente el contenido completo recibido.

La colección `channels` incluye los canales habilitados, registro, unidad, umbrales, histéresis y muestras consecutivas. Puede utilizarse para una alarma local futura en el gateway, pero el backend continúa siendo la autoridad del estado, la deduplicación y el flujo de atención. El gateway no debe crear alarmas de portal directamente ni omitir la telemetría que originó la condición.

## Captura cruda (gateway 1.4.0+)

El personal de HOIT pide una captura desde Configuración → Gateway → «Captura cruda» (5–60 min, barrido 0–2000 por omisión). El portal la ofrece en las respuestas de heartbeat e ingestión como:

```json
"capture": { "id": "uuid", "durationSeconds": 1800, "scanStart": 0, "scanEnd": 2000 }
```

Mientras dura, el gateway escribe en `CAM5_STATE_DIR/capture.txt`, solo leyendo (FC03/FC04):

- cada 60 s, las tramas Modbus TCP en hexadecimal (pedido `>` y respuesta `<`, cabecera MBAP + PDU) de FC03 418–522 de cada controlador, con los valores decodificados (8000/FFFF = sin dato);
- al inicio (gateway 1.4.1+), un sondeo de Unit ID: una lectura FC03 418+81 con cada unidad 0–247 y 255 en cada IP, sin reintentos. Cada lector externo conectado al CAM-5 responde por Modbus TCP con su dirección Modbus (manual CAM Display Tool §1.1.11.3); el gateway normal lee solo la unidad configurada (1 por omisión). Las respuestas iguales a una anterior se resumen en una línea; las distintas se escriben completas con las temperaturas T1–T12. Una unidad que responde con datos propios se agrega en el portal como otro controlador con la misma IP y ese Unit ID. El primer barrido empieza al terminar el sondeo (hasta unos 4 min por controlador si las unidades vacías no responden);
- cada 10 min, un barrido FC03 y FC04 del rango pedido; los rangos con excepción Modbus se agrupan en una línea.

Al terminar sube el texto con `POST /gateway/capture?id=<uuid>` (text/plain, máx. 4 MiB) y lo borra; si no hay red reintenta cada 2 min, también después de un reinicio (`capture.ready`). El portal deja descargar el archivo desde la misma tarjeta y borrarlo; además borra solo las capturas de más de 30 días, conservando siempre las 5 más recientes de cada gateway. Si una captura se borra antes de que el gateway la suba, el portal responde 404 y el gateway la descarta. Una solicitud sin respuesta vence a las 6 h.
