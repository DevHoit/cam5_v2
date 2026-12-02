/*
 * capture.c — captura cruda a pedido del portal (ver capture.h).
 *
 * Todo es de solo lectura (FC03/FC04 a través de modbus_read). Cada vuelta del ciclo principal hace
 * lecturas por a lo más CAPTURE_TICK_BUDGET segundos para no atrasar la lectura normal ni el vigilante.
 */
#include "capture.h"

#include "util.h"

#include <errno.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define CAPTURE_MAX_BYTES (3500L * 1024) /* el portal acepta hasta 4 MiB */
#define CAPTURE_UPLOAD_MAX ((size_t) 4 * 1024 * 1024)
#define SNAPSHOT_EVERY_SECONDS 60.0
#define SCAN_EVERY_SECONDS 600.0
#define FIRST_SCAN_DELAY_SECONDS 5.0
#define CAPTURE_TICK_BUDGET 0.4
#define UPLOAD_RETRY_SECONDS 120.0
#define SCAN_ERROR_LIMIT 3
#define SNAPSHOT_START 418
#define SNAPSHOT_COUNT 105 /* 418–522: mapa R1.6 completo */
#define SCAN_MAX_BLOCK 125
#define STACK_MAX 32

static const int SCAN_FUNCTIONS[2] = { 3, 4 };

static struct {
    char path[600];
    char ready_path[600];
    char done_path[600];
    char done_id[40];
    /* Captura en curso */
    int active;
    char id[40];
    FILE *fp;
    long bytes;
    int full;
    double end_mono;
    int scan_start, scan_end;
    double next_snapshot;
    double next_scan;
    int scans_started;
    /* Barrido en curso */
    int scanning;
    int scan_dev;
    int scan_fn;
    int scan_pos;
    int section_open;
    int scan_errors;
    int stack[STACK_MAX][2];
    int sp;
    int exc_start, exc_end, exc_code; /* excepciones contiguas aún sin escribir; exc_start < 0: ninguna */
    /* Tramas */
    const char *tap_code;
    int tap_address;
    /* Subida pendiente */
    int upload_pending;
    char upload_id[40];
    double next_upload;
} C = { .exc_start = -1 };

static void out(const char *fmt, ...) CAM5_PRINTF(1, 2);

static void out(const char *fmt, ...)
{
    if (!C.fp)
        return;
    if (C.bytes > CAPTURE_MAX_BYTES) {
        C.full = 1;
        return;
    }
    va_list ap;
    va_start(ap, fmt);
    int n = vfprintf(C.fp, fmt, ap);
    va_end(ap);
    if (n > 0)
        C.bytes += n;
}

static const char *now_iso(char buf[ISO_LEN + 1])
{
    iso_from_ms(wall_ms(), buf);
    return buf;
}

size_t capture_format_hex(char *out_buf, size_t size, char dir, const unsigned char *data, size_t len)
{
    static const char digits[] = "0123456789ABCDEF";
    size_t pos = 0;
    if (size < 2)
        return 0;
    out_buf[pos++] = dir;
    for (size_t i = 0; i < len && pos + 4 < size; i++) {
        out_buf[pos++] = ' ';
        out_buf[pos++] = digits[data[i] >> 4];
        out_buf[pos++] = digits[data[i] & 15];
    }
    out_buf[pos] = '\0';
    return pos;
}

size_t capture_format_value(char *out_buf, size_t size, int address, uint16_t value)
{
    int n;
    if (value == 0x8000 || value == 0xFFFF)
        n = snprintf(out_buf, size, "%04d=%04X sin-dato", address, value);
    else
        n = snprintf(out_buf, size, "%04d=%04X %d", address, value, (int) (int16_t) value);
    return n < 0 ? 0 : (size_t) n;
}

/* Observador de modbus.c: escribe cada trama y decodifica las respuestas FC03/FC04. */
static void tap(void *ctx, const modbus_client *mb, char dir, const unsigned char *data, size_t len)
{
    (void) ctx;
    (void) mb;
    char ts[ISO_LEN + 1], line[1024];
    capture_format_hex(line, sizeof(line), dir, data, len);
    out("%s %s %s\n", now_iso(ts), C.tap_code ? C.tap_code : "?", line);
    if (dir == '>' && len >= 12) {
        C.tap_address = (data[8] << 8) | data[9];
        return;
    }
    if (dir != '<' || len < 9)
        return;
    int function = data[7];
    if (function & 0x80) {
        out("    excepción Modbus %02d\n", data[8]);
        return;
    }
    if ((function != 3 && function != 4) || (size_t) data[8] + 9 != len)
        return;
    int count = data[8] / 2;
    for (int i = 0; i < count; i++) {
        char value[48];
        uint16_t raw = (uint16_t) ((data[9 + i * 2] << 8) | data[10 + i * 2]);
        capture_format_value(value, sizeof(value), C.tap_address + i, raw);
        out("%s%s%s", i % 6 == 0 ? "    " : "  ", value, i % 6 == 5 || i == count - 1 ? "\n" : "");
    }
}

/* ---- Estado persistente ------------------------------------------------ */

static int valid_id(const char *id)
{
    if (!id || strlen(id) != 36)
        return 0;
    for (int i = 0; i < 36; i++) {
        char c = id[i];
        int dash = i == 8 || i == 13 || i == 18 || i == 23;
        if (dash ? c != '-' : !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')))
            return 0;
    }
    return 1;
}

static void read_id(const char *path, char out_id[40])
{
    size_t len = 0;
    char *text = read_file(path, &len, 128);
    out_id[0] = '\0';
    if (!text)
        return;
    if (len >= 36) {
        text[36] = '\0';
        if (valid_id(text))
            copy_str(out_id, 40, text);
    }
    free(text);
}

void capture_init(const char *state_dir)
{
    snprintf(C.path, sizeof(C.path), "%s/capture.txt", state_dir);
    snprintf(C.ready_path, sizeof(C.ready_path), "%s/capture.ready", state_dir);
    snprintf(C.done_path, sizeof(C.done_path), "%s/capture.done", state_dir);
    read_id(C.done_path, C.done_id);
    read_id(C.ready_path, C.upload_id);
    if (C.upload_id[0]) {
        C.upload_pending = 1;
        C.next_upload = 0;
        LOGI("Captura cruda %s pendiente de subir", C.upload_id);
    }
}

int capture_busy(void)
{
    return C.active || C.upload_pending;
}

/* ---- Inicio y fin ------------------------------------------------------- */

static void close_file(void)
{
    modbus_set_tap(NULL, NULL);
    if (C.fp)
        fclose(C.fp);
    C.fp = NULL;
    C.active = 0;
    C.scanning = 0;
}

void capture_offer(const json_node *offer, const char *gateway_code, const char *boot_id, int register_offset,
                   const capture_target *targets, int ntargets)
{
    if (!offer || offer->type != JSON_OBJECT || !C.path[0])
        return;
    const char *id = json_string_or(json_get(offer, "id"), NULL);
    if (!valid_id(id) || !strcmp(id, C.done_id) || C.upload_pending)
        return;
    if (C.active && !strcmp(id, C.id))
        return;
    if (C.active) {
        LOGW("Captura cruda %s reemplazada por %s", C.id, id);
        close_file();
        unlink(C.path);
    }
    int duration = (int) json_number_or(json_get(offer, "durationSeconds"), 1800);
    int start = (int) json_number_or(json_get(offer, "scanStart"), 0);
    int end = (int) json_number_or(json_get(offer, "scanEnd"), 2000);
    duration = duration < 60 ? 60 : duration > 3600 ? 3600 : duration;
    start = start < 0 ? 0 : start > 65535 ? 65535 : start;
    end = end < start ? start : end > 65535 ? 65535 : end;
    if (end - start + 1 > 5000)
        end = start + 4999;

    C.fp = fopen(C.path, "w");
    if (!C.fp) {
        LOGE("No se pudo crear %s: %s", C.path, strerror(errno));
        return;
    }
    copy_str(C.id, sizeof(C.id), id);
    C.active = 1;
    C.bytes = 0;
    C.full = 0;
    C.end_mono = mono_now() + duration;
    C.scan_start = start;
    C.scan_end = end;
    C.next_snapshot = 0;
    C.next_scan = mono_now() + FIRST_SCAN_DELAY_SECONDS;
    C.scans_started = 0;
    C.scanning = 0;

    char ts[ISO_LEN + 1];
    out("# Captura cruda HoitLive Core · gateway %s · versión %s · arranque %s\n", gateway_code ? gateway_code : "?", CAM5_VERSION,
        boot_id ? boot_id : "?");
    out("# Captura %s · inicio %s · duración %d s · barrido %d–%d (FC03 y FC04) cada %d min\n", C.id, now_iso(ts), duration, start, end,
        (int) (SCAN_EVERY_SECONDS / 60));
    out("# Desplazamiento de registros CAM5_REGISTER_OFFSET=%d (las direcciones de las tramas ya lo incluyen; las del barrido no)\n",
        register_offset);
    out("# Controladores:\n");
    for (int i = 0; i < ntargets; i++) {
        const modbus_client *mb = targets[i].mb;
        out("#   %s %s:%d unidad %d · timeout %d ms · reintentos %d · %d registros por lectura%s\n", targets[i].code, mb->host, mb->port,
            mb->unit_id, mb->timeout_ms, mb->retries, mb->max_read, targets[i].failing ? " · SIN COMUNICACIÓN al iniciar" : "");
    }
    out("# Instantánea cada %d s: FC03 %d–%d. Línea «>» = pedido, «<» = respuesta (cabecera MBAP + PDU, hexadecimal).\n",
        (int) SNAPSHOT_EVERY_SECONDS, SNAPSHOT_START, SNAPSHOT_START + SNAPSHOT_COUNT - 1);
    out("# Valores: dirección=hex decimal-con-signo; 8000 y FFFF son los códigos «sin dato» del CAM-5.\n");
    out("# Barrido: «FCnn dirección: valores hex», o rangos con excepción Modbus (02 = dirección no disponible).\n\n");
    fflush(C.fp);
    LOGI("Captura cruda %s iniciada: %d s, barrido %d–%d en %s", C.id, duration, start, end, C.path);
}

static void finish(const char *reason)
{
    char ts[ISO_LEN + 1];
    long written = C.bytes;
    C.full = 0;
    C.bytes = 0; /* el pie se escribe aunque se haya alcanzado el máximo */
    if (C.scanning)
        out("\n# Barrido %d incompleto al terminar la captura.\n", C.scans_started);
    out("\n# Fin %s · %s · %ld B\n", now_iso(ts), reason, written);
    close_file();
    if (write_file_atomic(C.ready_path, C.id, strlen(C.id)) != 0)
        LOGW("No se pudo marcar la captura como lista: %s", strerror(errno));
    copy_str(C.upload_id, sizeof(C.upload_id), C.id);
    C.upload_pending = 1;
    C.next_upload = 0;
    LOGI("Captura cruda %s terminada (%s); se sube al portal", C.id, reason);
}

static void mark_done(void)
{
    unlink(C.path);
    unlink(C.ready_path);
    copy_str(C.done_id, sizeof(C.done_id), C.upload_id);
    if (write_file_atomic(C.done_path, C.done_id, strlen(C.done_id)) != 0)
        LOGW("No se pudo registrar la captura subida: %s", strerror(errno));
    C.upload_pending = 0;
}

static void upload(http_client *http, const char *token)
{
    size_t len = 0;
    char *data = read_file(C.path, &len, CAPTURE_UPLOAD_MAX);
    if (!data || len == 0) {
        LOGW("Captura cruda %s sin archivo legible; se descarta", C.upload_id);
        free(data);
        mark_done();
        return;
    }
    char path[96], err[300];
    snprintf(path, sizeof(path), "/gateway/capture?id=%s", C.upload_id);
    http_response resp;
    int rc = http_request(http, "POST", path, token, data, len, NULL, &resp, err, sizeof(err));
    free(data);
    if (rc != 0) {
        LOGW("Subida de la captura %s fallida: %s; reintento en %d s", C.upload_id, err, (int) UPLOAD_RETRY_SECONDS);
        C.next_upload = mono_now() + UPLOAD_RETRY_SECONDS;
        return;
    }
    int status = resp.status;
    http_response_free(&resp);
    if (status >= 200 && status < 300) {
        LOGI("Captura cruda %s subida (%lu B)", C.upload_id, (unsigned long) len);
        mark_done();
    } else if (status == 400 || status == 404 || status == 409 || status == 413) {
        LOGW("El portal no aceptó la captura %s (HTTP %d); se descarta", C.upload_id, status);
        mark_done();
    } else {
        LOGW("Subida de la captura %s: HTTP %d; reintento en %d s", C.upload_id, status, (int) UPLOAD_RETRY_SECONDS);
        C.next_upload = mono_now() + UPLOAD_RETRY_SECONDS;
    }
}

/* ---- Instantánea -------------------------------------------------------- */

static void snapshot(const capture_target *targets, int ntargets, int register_offset)
{
    char ts[ISO_LEN + 1];
    out("== Instantánea %s\n", now_iso(ts));
    modbus_set_tap(tap, NULL);
    for (int i = 0; i < ntargets; i++) {
        uint16_t values[SNAPSHOT_COUNT];
        modbus_error err;
        C.tap_code = targets[i].code;
        if (modbus_read(targets[i].mb, 3, SNAPSHOT_START, SNAPSHOT_COUNT, register_offset, values, &err) != 0)
            out("%s %s error %s: %s\n", now_iso(ts), targets[i].code, err.code, err.message);
    }
    modbus_set_tap(NULL, NULL);
    C.tap_code = NULL;
    out("\n");
}

/* ---- Barrido ------------------------------------------------------------ */

static void flush_exceptions(void)
{
    if (C.exc_start < 0)
        return;
    if (C.exc_start == C.exc_end)
        out("  FC%02d %04d: excepción %02d\n", SCAN_FUNCTIONS[C.scan_fn], C.exc_start, C.exc_code);
    else
        out("  FC%02d %04d–%04d: excepción %02d\n", SCAN_FUNCTIONS[C.scan_fn], C.exc_start, C.exc_end, C.exc_code);
    C.exc_start = -1;
}

static void record_exception(int address, int code)
{
    if (C.exc_start >= 0 && C.exc_code == code && C.exc_end + 1 == address) {
        C.exc_end = address;
        return;
    }
    flush_exceptions();
    C.exc_start = C.exc_end = address;
    C.exc_code = code;
}

static void next_section(void)
{
    flush_exceptions();
    C.sp = 0;
    C.scan_pos = C.scan_start;
    C.scan_errors = 0;
    C.section_open = 0;
    if (++C.scan_fn > 1) {
        C.scan_fn = 0;
        C.scan_dev++;
    }
}

static void scan_steps(const capture_target *targets, int ntargets, int register_offset, double began)
{
    char ts[ISO_LEN + 1];
    while (C.scanning && mono_now() - began < CAPTURE_TICK_BUDGET) {
        if (C.scan_dev >= ntargets) {
            out("== Fin del barrido %d %s\n\n", C.scans_started, now_iso(ts));
            C.scanning = 0;
            return;
        }
        const capture_target *t = &targets[C.scan_dev];
        int function = SCAN_FUNCTIONS[C.scan_fn];
        if (!C.section_open) {
            out("-- Barrido %d · %s · FC%02d %d–%d · %s\n", C.scans_started, t->code, function, C.scan_start, C.scan_end, now_iso(ts));
            C.section_open = 1;
        }
        if (C.sp == 0) {
            if (C.scan_pos > C.scan_end) {
                next_section();
                continue;
            }
            int block = t->mb->max_read < SCAN_MAX_BLOCK ? t->mb->max_read : SCAN_MAX_BLOCK;
            if (block < 1)
                block = 1;
            int count = C.scan_end - C.scan_pos + 1 < block ? C.scan_end - C.scan_pos + 1 : block;
            C.stack[0][0] = C.scan_pos;
            C.stack[0][1] = count;
            C.sp = 1;
            C.scan_pos += count;
        }
        C.sp--;
        int address = C.stack[C.sp][0], count = C.stack[C.sp][1];
        uint16_t values[SCAN_MAX_BLOCK];
        modbus_error err;
        if (modbus_read(t->mb, function, address, count, register_offset, values, &err) == 0) {
            flush_exceptions();
            C.scan_errors = 0;
            for (int i = 0; i < count; i++) {
                if (i % 10 == 0)
                    out("  FC%02d %04d:", function, address + i);
                out(" %04X%s", values[i], i % 10 == 9 || i == count - 1 ? "\n" : "");
            }
        } else if (!strncmp(err.code, "MODBUS_EXCEPTION_", 17)) {
            C.scan_errors = 0;
            if (count > 1 && C.sp + 2 <= STACK_MAX) {
                int half = count / 2;
                C.stack[C.sp][0] = address + half;
                C.stack[C.sp][1] = count - half;
                C.stack[C.sp + 1][0] = address;
                C.stack[C.sp + 1][1] = half;
                C.sp += 2;
            } else {
                for (int i = 0; i < count; i++)
                    record_exception(address + i, atoi(err.code + 17));
            }
        } else {
            flush_exceptions();
            out("  FC%02d %04d+%d: %s %s\n", function, address, count, err.code, err.message);
            if (++C.scan_errors >= SCAN_ERROR_LIMIT) {
                out("  Barrido de %s interrumpido tras %d errores seguidos.\n", t->code, SCAN_ERROR_LIMIT);
                C.scan_fn = 1; /* salta también la otra función de este controlador */
                next_section();
            }
        }
    }
}

void capture_tick(const capture_target *targets, int ntargets, int register_offset, http_client *http, const char *token)
{
    double now = mono_now();
    if (C.upload_pending) {
        if (now >= C.next_upload)
            upload(http, token);
        return;
    }
    if (!C.active)
        return;
    if (now >= C.end_mono) {
        finish("duración cumplida");
        return;
    }
    if (C.full) {
        finish("tamaño máximo alcanzado");
        return;
    }
    if (now >= C.next_snapshot) {
        C.next_snapshot = now + SNAPSHOT_EVERY_SECONDS;
        snapshot(targets, ntargets, register_offset);
    }
    if (!C.scanning && now >= C.next_scan && ntargets > 0) {
        C.next_scan = now + SCAN_EVERY_SECONDS;
        C.scanning = 1;
        C.scans_started++;
        C.scan_dev = 0;
        C.scan_fn = 0;
        C.scan_pos = C.scan_start;
        C.sp = 0;
        C.scan_errors = 0;
        C.section_open = 0;
        C.exc_start = -1;
    }
    if (C.scanning)
        scan_steps(targets, ntargets, register_offset, now);
    if (C.fp)
        fflush(C.fp);
}
