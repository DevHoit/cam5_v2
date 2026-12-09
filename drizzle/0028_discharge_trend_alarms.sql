-- Descargas parciales y superficiales del CAM5: las alarmas pasan del valor instantáneo a la tendencia.
-- El manual del CAM-5 (§4.2.4.2) indica que la medición UHF es aproximada y no lineal, y que solo sirve
-- para tendencias. Por eso:
--   1. Cada CAM5 recibe 24 canales nuevos: α (promedio corto), β (línea base) y φ (tendencia) de SD y PD
--      en los puertos UHF 1–4 (registros 499–522), habilitados donde el total del puerto ya lo está.
--   2. Solo φ alarma por omisión (advertencia 50, crítica 100); α y β quedan con la regla apagada.
--   3. La regla del valor instantáneo (SD1–4 y PD1–4 Total) se apaga y sus alarmas activas se resuelven.
UPDATE "measurement_quantities" SET "name" = 'Promedio corto (α)' WHERE "key" = 'alpha';--> statement-breakpoint
UPDATE "measurement_quantities" SET "name" = 'Línea base (β)' WHERE "key" = 'beta';--> statement-breakpoint
UPDATE "measurement_quantities" SET "name" = 'Tendencia (φ)' WHERE "key" = 'phi';--> statement-breakpoint
WITH trend("kind_code", "metric", "label", "offset") AS (
  VALUES ('A', 'alpha', 'promedio corto (α)', 0), ('B', 'beta', 'línea base (β)', 8), ('F', 'phi', 'tendencia (φ)', 16)
), discharge("type", "type_index", "type_name") AS (
  VALUES ('SD', 0, 'Descarga superficial'), ('PD', 1, 'Descarga parcial')
), port("port") AS (
  VALUES (1), (2), (3), (4)
), wanted AS (
  SELECT d."id" AS "device_id", d."model_id", t."kind_code", t."metric", t."label", t."offset", s."type", s."type_index", s."type_name", p."port"
  FROM "devices" d
  JOIN "device_models" m ON m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW'
  CROSS JOIN trend t CROSS JOIN discharge s CROSS JOIN port p
)
INSERT INTO "channels" ("device_id", "asset_id", "physical_input_id", "register_definition_id", "code", "name", "zone", "metric", "unit", "enabled", "display_order", "metadata")
SELECT w."device_id", total."asset_id", total."physical_input_id", rd."id",
  w."type" || w."port" || w."kind_code",
  w."type_name" || ' UHF ' || lpad(w."port"::text, 2, '0') || ' · ' || w."label",
  total."zone", w."metric", 'idx', total."enabled",
  36 + (w."offset" / 8) * 8 + w."type_index" * 4 + (w."port" - 1),
  jsonb_build_object('sourceId', 'UHF-' || lpad(w."port"::text, 2, '0'))
FROM wanted w
JOIN "register_definitions" rd ON rd."model_id" = w."model_id" AND rd."native_register" = 499 + w."offset" + w."type_index" * 4 + (w."port" - 1)
JOIN "channels" total ON total."device_id" = w."device_id" AND total."code" = w."type" || w."port"
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "alarm_rules" ("channel_id", "enabled", "warning_threshold", "critical_threshold", "hysteresis", "activation_samples", "recovery_samples", "stale_after_seconds")
SELECT c."id", c."metric" = 'phi' AND c."enabled", CASE WHEN c."metric" = 'phi' THEN 50 ELSE 40 END, CASE WHEN c."metric" = 'phi' THEN 100 ELSE 60 END, 5, 3, 3, 180
FROM "channels" c
JOIN "devices" d ON d."id" = c."device_id"
JOIN "device_models" m ON m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW'
WHERE c."metric" IN ('alpha', 'beta', 'phi')
ON CONFLICT ("channel_id") DO NOTHING;--> statement-breakpoint
UPDATE "alarm_rules" SET "enabled" = false, "updated_at" = now()
WHERE "channel_id" IN (SELECT c."id" FROM "channels" c JOIN "devices" d ON d."id" = c."device_id" JOIN "device_models" m ON m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW' WHERE c."metric" IN ('partial_discharge', 'surface_discharge') AND c."code" ~ '^(PD|SD)[1-4]$');--> statement-breakpoint
INSERT INTO "alarm_events" ("alarm_id", "event_type", "payload")
SELECT a."id", 'resolved_automatically', '{"reason":"instant_discharge_alarm_retired","detail":"Las alarmas de descarga pasan a evaluarse por tendencia (φ)."}'::jsonb
FROM "alarms" a
WHERE a."channel_id" IN (SELECT c."id" FROM "channels" c JOIN "devices" d ON d."id" = c."device_id" JOIN "device_models" m ON m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW' WHERE c."metric" IN ('partial_discharge', 'surface_discharge') AND c."code" ~ '^(PD|SD)[1-4]$') AND a."status" IN ('open', 'acknowledged');--> statement-breakpoint
UPDATE "alarms" SET "status" = 'resolved', "resolved_at" = now(), "resolved_by" = NULL
WHERE "channel_id" IN (SELECT c."id" FROM "channels" c JOIN "devices" d ON d."id" = c."device_id" JOIN "device_models" m ON m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW' WHERE c."metric" IN ('partial_discharge', 'surface_discharge') AND c."code" ~ '^(PD|SD)[1-4]$') AND "status" IN ('open', 'acknowledged');--> statement-breakpoint
UPDATE "alarm_rule_states" SET "active_alarm_id" = NULL, "current_severity" = 'normal', "current_kind" = 'threshold', "breach_count" = 0, "recovery_count" = 0, "updated_at" = now()
WHERE "rule_id" IN (SELECT r."id" FROM "alarm_rules" r WHERE r."channel_id" IN (SELECT c."id" FROM "channels" c JOIN "devices" d ON d."id" = c."device_id" JOIN "device_models" m ON m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW' WHERE c."metric" IN ('partial_discharge', 'surface_discharge') AND c."code" ~ '^(PD|SD)[1-4]$'));
