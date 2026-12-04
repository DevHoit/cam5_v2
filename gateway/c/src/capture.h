/*
 * capture.h — captura cruda a pedido del portal.
 *
 * El personal de HOIT la pide desde el portal; el gateway la recibe como "capture" en la respuesta
 * de un heartbeat o de un lote. Durante la duración pedida escribe en CAM5_STATE_DIR/capture.txt:
 *   - cada 60 s, las tramas Modbus TCP en hexadecimal (pedido y respuesta) de la lectura FC03 418–522
 *     de cada controlador, con los valores decodificados;
 *   - al inicio (1.4.1+), un sondeo de Unit ID: FC03 418+81 con las unidades 0–247 y 255 de cada IP,
 *     para encontrar los lectores externos que el CAM-5 publica con su propia dirección Modbus;
 *   - cada 10 min, un barrido de solo lectura FC03 y FC04 del rango pedido (excepciones agrupadas).
 * Al terminar sube el texto a POST /gateway/capture?id=… y lo borra. Nunca escribe en el CAM-5.
 */
#ifndef CAM5_CAPTURE_H
#define CAM5_CAPTURE_H

#include "compat.h"

#include "http.h"
#include "json.h"
#include "modbus.h"

typedef struct {
    const char *code;
    modbus_client *mb;
    int failing;
} capture_target;

/* Recupera una captura terminada que quedó sin subir antes de un reinicio. */
void capture_init(const char *state_dir);
/* Aplica la oferta "capture" del portal (NULL o ausente no hace nada). */
void capture_offer(const json_node *offer, const char *gateway_code, const char *boot_id, int register_offset,
                   const capture_target *targets, int ntargets);
/* Avanza la captura activa (lecturas acotadas en tiempo) o reintenta la subida pendiente. */
void capture_tick(const capture_target *targets, int ntargets, int register_offset, http_client *http, const char *token);
/* 1 mientras hay una captura en curso o pendiente de subir. */
int capture_busy(void);

/* Formato de una línea de tramas: "> 00 01 00 00 …" (expuesto para pruebas). */
size_t capture_format_hex(char *out, size_t size, char dir, const unsigned char *data, size_t len);
/* Valor de registro "0418=00F1 241", "0418=8000 sin-dato" o "0418=FFFF sin-dato". */
size_t capture_format_value(char *out, size_t size, int address, uint16_t value);

#endif
