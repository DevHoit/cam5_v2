-- Canales α/β/φ del CAM5: nombres cortos ("Tendencia φ · PD UHF 01") y φ primero en el orden. Solo se
-- renombran los que conservan el nombre de fábrica de la migración 0028; los editados a mano se respetan.
WITH trend("kind_code", "old_label", "new_label", "rank") AS (
  VALUES ('F', 'tendencia (φ)', 'Tendencia φ', 0), ('B', 'línea base (β)', 'Línea base β', 1), ('A', 'promedio corto (α)', 'Promedio corto α', 2)
), discharge("type", "type_index", "type_name") AS (
  VALUES ('SD', 0, 'Descarga superficial'), ('PD', 1, 'Descarga parcial')
), wanted AS (
  SELECT t.*, s.*, p."port"
  FROM trend t CROSS JOIN discharge s CROSS JOIN (VALUES (1), (2), (3), (4)) AS p("port")
)
UPDATE "channels" c SET
  "name" = CASE WHEN c."name" = w."type_name" || ' UHF ' || lpad(w."port"::text, 2, '0') || ' · ' || w."old_label"
    THEN w."new_label" || ' · ' || w."type" || ' UHF ' || lpad(w."port"::text, 2, '0') ELSE c."name" END,
  "display_order" = 36 + w."rank" * 8 + w."type_index" * 4 + (w."port" - 1),
  "updated_at" = now()
FROM wanted w, "devices" d, "device_models" m
WHERE c."code" = w."type" || w."port" || w."kind_code"
  AND c."metric" IN ('alpha', 'beta', 'phi')
  AND d."id" = c."device_id" AND m."id" = d."model_id" AND m."code" = 'CAM5-TPH-XDCW';
