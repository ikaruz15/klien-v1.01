import type { ConnectionTestResult, HrgaDatabase } from '../types/hrga';
import { isValidHttpUrl } from '../utils/format';

/**
 * REST / Google Apps Script Web App adapter blueprint.
 * When deploying against Google Sheets & Drive via Apps Script:
 * - GET  {url}?action=ping          -> { ok: true, message: "..." }
 * - GET  {url}?action=load          -> HrgaDatabase JSON
 * - POST {url} (body JSON)          -> { action: "sync", payload: HrgaDatabase, token? }
 */
export const restAdapter = {
  async testConnection(endpointUrl: string, authToken?: string): Promise<ConnectionTestResult> {
    const trimmed = endpointUrl.trim();
    if (!trimmed) {
      return { ok: false, message: 'Masukkan URL endpoint API / Google Apps Script terlebih dahulu.' };
    }
    if (!isValidHttpUrl(trimmed)) {
      return { ok: false, message: 'Format URL tidak valid. Gunakan awalan https:// atau http://.' };
    }

    const start = performance.now();
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    try {
      const separator = trimmed.includes('?') ? '&' : '?';
      const url = `${trimmed}${separator}action=ping`;
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (authToken?.trim()) {
        headers.Authorization = `Bearer ${authToken.trim()}`;
      }

      const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - start);

      if (!response.ok) {
        return {
          ok: false,
          latencyMs,
          message: `Server merespons dengan status HTTP ${response.status}. Periksa hak akses Web App & URL.`,
        };
      }

      return {
        ok: true,
        latencyMs,
        message: `Koneksi berhasil (${latencyMs} ms). Endpoint siap menerima sinkronisasi data.`,
      };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - start);
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, latencyMs, message: 'Waktu tunggu habis (timeout > 8 detik).' };
      }
      return {
        ok: false,
        latencyMs,
        message:
          'Tidak dapat terhubung ke endpoint. Pastikan URL aktif dan mengizinkan akses CORS (pada Apps Script pilih "Siapa saja").',
      };
    } finally {
      window.clearTimeout(timeoutId);
    }
  },

  async pushDatabase(endpointUrl: string, db: HrgaDatabase, authToken?: string): Promise<void> {
    if (!isValidHttpUrl(endpointUrl)) {
      throw new Error('URL endpoint tidak valid.');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'text/plain;charset=utf-8', // Avoids preflight CORS blocks on Google Apps Script
    };
    if (authToken?.trim()) {
      headers.Authorization = `Bearer ${authToken.trim()}`;
    }
    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action: 'sync',
        timestamp: new Date().toISOString(),
        payload: db,
      }),
    });
    if (!response.ok) {
      throw new Error(`Sinkronisasi gagal (HTTP ${response.status}).`);
    }
  },
};
