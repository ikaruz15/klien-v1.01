import { useCallback, useEffect, useRef, useState } from 'react';
import type { NavPage, TicketStatus, UserRole } from '../types/hrga';

const UI_STATE_KEY = 'hrga_ops_ui_state_v1';
const DRAFT_PREFIX = 'hrga_ops_draft_';

export type ControlCardMode = 'general' | 'service';

export interface PersistedUiState {
  role: UserRole;
  activePage: NavPage;
  // Fleet
  fleetTab: 'units' | 'placement' | 'tax' | 'serviceHistory' | 'form' | 'loans' | 'fieldAudit';
  fleetSearch: string;
  fleetDueFilter: 'all' | 'due';
  selectedVehicleId: string;
  controlCardVehicleId: string | null;
  controlCardMode: ControlCardMode;
  // Placement filters
  placementSubTab: 'list' | 'history';
  placementGroupFilter: string;
  placementLocationFilter: string;
  placementPlannedFilter: string;
  placementCategoryFilter: string;
  placementHolderFilter: string;
  placementOnlyUnverified: boolean;
  placementSearch: string;
  // Spare Keys
  spareKeyTab: 'overview' | 'batch' | 'history';
  spareKeySearch: string;
  spareKeyFilter: string;
  // Building
  buildingTab: 'tickets' | 'form' | 'locations';
  buildingSearch: string;
  buildingStatusFilter: 'Semua' | TicketStatus;
  buildingLocationFilter: string;
  // History
  historyScope: 'all' | 'fleet' | 'building' | 'imports';
  historySearch: string;
  historyStatusFilter: 'Semua' | TicketStatus;
  historyLocationFilter: string;
  historyDateFrom: string;
  historyDateTo: string;
  // Settings
  settingsTab: 'general' | 'import' | 'users' | 'vehicles' | 'locations' | 'categories' | 'developer';
  // Developer maintenance UI flag (always verified by active Developer session token)
  devConsoleOpen: boolean;
  loginMode: 'client' | 'developer';
}

const DEFAULT_UI_STATE: PersistedUiState = {
  role: 'admin',
  activePage: 'dashboard',
  fleetTab: 'units',
  fleetSearch: '',
  fleetDueFilter: 'all',
  selectedVehicleId: '',
  controlCardVehicleId: null,
  controlCardMode: 'general',
  placementSubTab: 'list',
  placementGroupFilter: 'all',
  placementLocationFilter: 'all',
  placementPlannedFilter: 'all',
  placementCategoryFilter: 'all',
  placementHolderFilter: 'all',
  placementOnlyUnverified: false,
  placementSearch: '',
  spareKeyTab: 'overview',
  spareKeySearch: '',
  spareKeyFilter: 'all',
  buildingTab: 'tickets',
  buildingSearch: '',
  buildingStatusFilter: 'Semua',
  buildingLocationFilter: 'all',
  historyScope: 'all',
  historySearch: '',
  historyStatusFilter: 'Semua',
  historyLocationFilter: 'all',
  historyDateFrom: '',
  historyDateTo: '',
  settingsTab: 'general',
  devConsoleOpen: false,
  loginMode: 'client',
};

const VALID_PAGES: NavPage[] = ['dashboard', 'fleet', 'sparekeys', 'building', 'history', 'settings'];

function readHashParams(): Partial<PersistedUiState> {
  try {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return {};
    const params = new URLSearchParams(raw);
    const out: Partial<PersistedUiState> = {};

    const page = params.get('page') as NavPage | null;
    if (page && VALID_PAGES.includes(page)) out.activePage = page;

    const ftab = params.get('ftab');
    if (
      ftab === 'units' ||
      ftab === 'placement' ||
      ftab === 'tax' ||
      ftab === 'serviceHistory' ||
      ftab === 'form' ||
      ftab === 'loans' ||
      ftab === 'fieldAudit'
    ) {
      out.fleetTab = ftab;
    }

    const psub = params.get('psub');
    if (psub === 'list' || psub === 'history') out.placementSubTab = psub;

    const veh = params.get('veh');
    if (veh) out.selectedVehicleId = veh;

    const cc = params.get('cc');
    if (cc) out.controlCardVehicleId = cc;

    const ccmode = params.get('ccmode');
    if (ccmode === 'general' || ccmode === 'service') out.controlCardMode = ccmode;

    const stab = params.get('stab');
    if (
      stab === 'general' ||
      stab === 'import' ||
      stab === 'users' ||
      stab === 'vehicles' ||
      stab === 'locations' ||
      stab === 'categories' ||
      stab === 'developer'
    ) {
      out.settingsTab = stab;
    }

    const mode = params.get('mode');
    if (mode === 'client') {
      out.loginMode = 'client';
    }

    const ktab = params.get('ktab');
    if (ktab === 'overview' || ktab === 'batch' || ktab === 'history') out.spareKeyTab = ktab;

    const btab = params.get('btab');
    if (btab === 'tickets' || btab === 'form' || btab === 'locations') out.buildingTab = btab;

    const hscope = params.get('hscope');
    if (
      hscope === 'all' ||
      hscope === 'fleet' ||
      hscope === 'building' ||
      hscope === 'imports'
    ) {
      out.historyScope = hscope;
    }

    return out;
  } catch {
    return {};
  }
}

export function loadPersistedUiState(): PersistedUiState {
  let stored: Partial<PersistedUiState> = {};
  try {
    const raw = window.localStorage.getItem(UI_STATE_KEY);
    if (raw) {
      stored = JSON.parse(raw) as Partial<PersistedUiState>;
    }
  } catch {
    stored = {};
  }
  const fromHash = readHashParams();
  return {
    ...DEFAULT_UI_STATE,
    ...stored,
    ...fromHash,
  };
}

export function savePersistedUiState(patch: Partial<PersistedUiState>): PersistedUiState {
  const current = loadPersistedUiState();
  const next: PersistedUiState = { ...current, ...patch };
  try {
    window.localStorage.setItem(UI_STATE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors for UI preferences
  }

  // Sync key navigation context into URL hash so bookmarks/refreshes preserve exact spot
  try {
    const params = new URLSearchParams();
    params.set('page', next.activePage);
    if (next.activePage === 'fleet') {
      params.set('ftab', next.fleetTab);
      if (next.fleetTab === 'placement') {
        params.set('psub', next.placementSubTab);
      }
      if (next.selectedVehicleId) params.set('veh', next.selectedVehicleId);
      if (next.controlCardVehicleId) {
        params.set('cc', next.controlCardVehicleId);
        params.set('ccmode', next.controlCardMode);
      }
    } else if (next.activePage === 'settings') {
      params.set('stab', next.settingsTab);
    } else if (next.activePage === 'sparekeys') {
      params.set('ktab', next.spareKeyTab);
    } else if (next.activePage === 'building') {
      params.set('btab', next.buildingTab);
    } else if (next.activePage === 'history') {
      params.set('hscope', next.historyScope);
    }
    const newHash = `#${params.toString()}`;
    if (window.location.hash !== newHash) {
      window.history.replaceState(null, '', newHash);
    }
  } catch {
    // ignore history errors inside strict sandbox
  }

  return next;
}

/**
 * Lightweight form draft persistence in LocalStorage.
 * Restores unsaved inputs across page refresh (F5).
 */
export function useFormDraft<T extends Record<string, unknown>>(
  draftKey: string,
  initialValue: T,
  enabled = true
) {
  const storageKey = `${DRAFT_PREFIX}${draftKey}`;
  const [hasDraft, setHasDraft] = useState<boolean>(() => {
    if (!enabled) return false;
    try {
      return Boolean(window.localStorage.getItem(storageKey));
    } catch {
      return false;
    }
  });

  const [state, setState] = useState<T>(() => {
    if (!enabled) return initialValue;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<T>;
        return { ...initialValue, ...parsed };
      }
    } catch {
      // ignore corrupted drafts
    }
    return initialValue;
  });

  const skipFirstRef = useRef(true);

  useEffect(() => {
    if (!enabled) return;
    if (skipFirstRef.current) {
      skipFirstRef.current = false;
      return;
    }
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
      setHasDraft(true);
    } catch {
      // ignore storage quota errors on huge drafts (e.g. photo data URLs)
    }
  }, [storageKey, state, enabled]);

  const clearDraft = useCallback(() => {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
    setHasDraft(false);
    skipFirstRef.current = true;
    setState(initialValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return { draft: state, setDraft: setState, hasDraft, clearDraft };
}
