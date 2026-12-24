import type { AuthSession, HrgaDatabase } from '../types/hrga';
import { isValidHttpUrl } from '../utils/format';

export type ApiActionType = 'ping' | 'setup' | 'pull' | 'push';

export interface ApiActionResult<T = unknown> {
  ok: boolean;
  message: string;
  latencyMs?: number;
  data?: T;
}

interface DeveloperPayloadEnvelope {
  action: ApiActionType;
  timestamp: string;
  actor: {
    id: string;
    username: string;
    fullName: string;
    role: 'developer';
  };
  token: string;
  apiKey?: string;
  payload?: unknown;
}

function assertDeveloperSession(session: AuthSession | null): AuthSession {
  if (!session || !session.token || session.user.role !== 'developer') {
    throw new Error(
      'Akses ditolak: aksi koneksi database hanya diizinkan untuk role DEVELOPER dengan sesi valid.'
    );
  }
  return session;
}

function assertValidEndpoint(endpointUrl: string): string {
  const trimmed = endpointUrl.trim();
  if (!trimmed) {
    throw new Error('URL endpoint Google Apps Script / REST API wajib diisi terlebih dahulu.');
  }
  if (!isValidHttpUrl(trimmed)) {
    throw new Error('Format URL tidak valid. Gunakan awalan https:// atau http://.');
  }
  return trimmed;
}

async function sendDeveloperRequest<T>(
  action: ApiActionType,
  endpointUrl: string,
  session: AuthSession | null,
  apiKey?: string,
  payload?: unknown
): Promise<ApiActionResult<T>> {
  const validSession = assertDeveloperSession(session);
  const validUrl = assertValidEndpoint(endpointUrl);

  const envelope: DeveloperPayloadEnvelope = {
    action,
    timestamp: new Date().toISOString(),
    actor: {
      id: validSession.user.id,
      username: validSession.user.username,
      fullName: validSession.user.fullName,
      role: 'developer',
    },
    token: validSession.token,
    ...(apiKey?.trim() ? { apiKey: apiKey.trim() } : {}),
    ...(payload !== undefined ? { payload } : {}),
  };

  const start = performance.now();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12000);

  try {
    // Google Apps Script accepts POST text/plain cleanly without CORS preflight blocks
    const response = await fetch(validUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(envelope),
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - start);

    if (!response.ok) {
      return {
        ok: false,
        latencyMs,
        message: `Endpoint merespons HTTP ${response.status}. Periksa deployment Web App GAS & token API.`,
      };
    }

    let parsed: { ok?: boolean; message?: string; data?: T } | null = null;
    try {
      parsed = (await response.json()) as { ok?: boolean; message?: string; data?: T };
    } catch {
      parsed = null;
    }

    if (parsed && parsed.ok === false) {
      return {
        ok: false,
        latencyMs,
        message: parsed.message || `Aksi "${action}" ditolak oleh server backend.`,
      };
    }

    return {
      ok: true,
      latencyMs,
      data: parsed?.data,
      message:
        parsed?.message ||
        `Aksi "${action}" berhasil dieksekusi (${latencyMs} ms) dengan otorisasi DEVELOPER.`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        latencyMs,
        message: 'Waktu tunggu habis (timeout > 12 detik). Periksa ketersediaan Web App.',
      };
    }
    return {
      ok: false,
      latencyMs,
      message:
        'Tidak dapat menjangkau endpoint. Pastikan URL Web App aktif, HTTPS, dan mengizinkan akses CORS.',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Developer-only API & Google Apps Script Web App service layer.
 * Every action validates role === 'developer' and embeds actor + session token in payload.
 */
export const apiService = {
  ping(endpointUrl: string, session: AuthSession | null, apiKey?: string): Promise<ApiActionResult> {
    return sendDeveloperRequest('ping', endpointUrl, session, apiKey);
  },

  setupDatabase(
    endpointUrl: string,
    session: AuthSession | null,
    apiKey?: string
  ): Promise<ApiActionResult> {
    return sendDeveloperRequest('setup', endpointUrl, session, apiKey, {
      schemaVersion: 4,
      sheets: [
        'Vehicles',
        'TaxRecords',
        'FleetLogs',
        'VehicleLoans',
        'SpareKeyLogs',
        'PlacementLocations',
        'PlacementMutations',
        'Locations',
        'Categories',
        'BuildingTickets',
        'ImportLogs',
        'VehicleAuditLogs',
        'SystemAuditLogs',
        'Users',
      ],
    });
  },

  pullDatabase(
    endpointUrl: string,
    session: AuthSession | null,
    apiKey?: string
  ): Promise<ApiActionResult<Partial<HrgaDatabase>>> {
    return sendDeveloperRequest<Partial<HrgaDatabase>>('pull', endpointUrl, session, apiKey);
  },

  pushDatabase(
    endpointUrl: string,
    db: HrgaDatabase,
    session: AuthSession | null,
    apiKey?: string
  ): Promise<ApiActionResult> {
    return sendDeveloperRequest('push', endpointUrl, session, apiKey, {
      database: {
        ...db,
        // Never leak API secrets inside synced payload data copy
        settings: {
          ...db.settings,
          apiAuthToken: '',
        },
      },
    });
  },
};
