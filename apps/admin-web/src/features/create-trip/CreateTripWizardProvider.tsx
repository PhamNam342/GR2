import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import type { SheetPreviewResponse } from '@tour/shared';
import { WizardContext } from './wizard-context';
import type { TripInfo, WizardContextValue, WizardState } from './wizard-context';

const STORAGE_KEY = 'tour.create-trip-wizard';

function initialState(): WizardState {
  return {
    trip: { name: '', code: '', startDate: '', endDate: '', sheetUrl: '' },
    mode: 'sheet',
    preview: null,
    manual: { rounds: [], buses: [], guides: [] },
    passengers: [],
    assignments: [],
    idempotencyKey: crypto.randomUUID(),
  };
}

function loadState(): WizardState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<WizardState>;
      const base = initialState();
      return { ...base, ...saved, manual: { ...base.manual, ...saved.manual } };
    }
  } catch {
    // sessionStorage có thể bị chặn (chế độ riêng tư) – dùng state rỗng
  }
  return initialState();
}

export function CreateTripWizardProvider({ children }: { children?: ReactNode }) {
  const [state, setState] = useState<WizardState>(loadState);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // bỏ qua: chỉ mất khả năng giữ dữ liệu khi F5
    }
  }, [state]);

  const setTrip = useCallback((patch: Partial<TripInfo>) => {
    setState(s => ({ ...s, trip: { ...s.trip, ...patch } }));
  }, []);

  const setMode = useCallback<WizardContextValue['setMode']>(mode => {
    setState(s => {
      if (s.mode === mode) return s;
      // Đổi cách nhập: dữ liệu khách / phân công của cách cũ không còn đúng
      return {
        ...s,
        mode,
        passengers: [],
        assignments: [],
        preview: mode === 'sheet' ? s.preview : null,
      };
    });
  }, []);

  const setPreview = useCallback((preview: SheetPreviewResponse) => {
    setState(s => ({
      ...s,
      mode: 'sheet',
      preview,
      passengers: preview.data.passengers.map(p => ({ ...p })),
      assignments: preview.data.assignments.map(a => ({ ...a })),
    }));
  }, []);

  const setManual = useCallback<WizardContextValue['setManual']>(updater => {
    setState(s => ({ ...s, manual: updater(s.manual) }));
  }, []);

  const setPassengers = useCallback<WizardContextValue['setPassengers']>(updater => {
    setState(s => ({ ...s, passengers: updater(s.passengers) }));
  }, []);

  const setAssignment = useCallback<WizardContextValue['setAssignment']>(
    (busCode, roundOrder, guideEmail) => {
      setState(s => {
        const rest = s.assignments.filter(
          a => !(a.busCode === busCode && a.roundOrder === roundOrder),
        );
        const existing = s.assignments.find(
          a => a.busCode === busCode && a.roundOrder === roundOrder,
        );
        return {
          ...s,
          assignments: guideEmail
            ? [...rest, { row: existing?.row ?? 0, busCode, roundOrder, guideEmail }]
            : rest,
        };
      });
    },
    [],
  );

  const setAssignments = useCallback<WizardContextValue['setAssignments']>(updater => {
    setState(s => ({ ...s, assignments: updater(s.assignments) }));
  }, []);

  const renameBus = useCallback<WizardContextValue['renameBus']>((from, to) => {
    if (from === to) return;
    setState(s => ({
      ...s,
      passengers: s.passengers.map(p => (p.busCode === from ? { ...p, busCode: to || null } : p)),
      assignments: s.assignments.map(a => (a.busCode === from ? { ...a, busCode: to } : a)),
    }));
  }, []);

  const reset = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setState(initialState());
  }, []);

  const value = useMemo(
    () => ({
      state,
      setTrip,
      setMode,
      setPreview,
      setManual,
      setPassengers,
      setAssignment,
      setAssignments,
      renameBus,
      reset,
    }),
    [
      state,
      setTrip,
      setMode,
      setPreview,
      setManual,
      setPassengers,
      setAssignment,
      setAssignments,
      renameBus,
      reset,
    ],
  );

  return <WizardContext.Provider value={value}>{children ?? <Outlet />}</WizardContext.Provider>;
}
