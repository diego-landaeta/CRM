import { useState } from 'react';
import ConfirmDialog from '@/shared/components/ui/ConfirmDialog';

type ConfirmTone = 'destructive' | 'default' | 'warning';

interface ConfirmState {
  open: boolean;
  title: string;
  message: string;
  onConfirm: (() => void) | null;
  tone: ConfirmTone;
  confirmLabel: string;
}

const EMPTY_CONFIRM: ConfirmState = { open: false, title: '', message: '', onConfirm: null, tone: 'destructive', confirmLabel: 'Eliminar' };

/**
 * El mismo `useConfirm` local que ya usa `modules/settings/.../shared.tsx`:
 * en `staging` no hay un `ConfirmProvider` compartido (el de
 * `@/shared/components/ui/useConfirm` solo existe en la rama sin fusionar del
 * #212/Meta Portfolio). Un hook por módulo, sobre el mismo `ConfirmDialog`.
 */
export function useConfirm() {
  const [state, setState] = useState<ConfirmState>(EMPTY_CONFIRM);
  const ask = (title: string, message: string, onConfirm: () => void, tone: ConfirmTone = 'destructive', confirmLabel: string = 'Eliminar') =>
    setState({ open: true, title, message, onConfirm, tone, confirmLabel });
  const close = () => setState(EMPTY_CONFIRM);
  const dialog = (
    <ConfirmDialog
      open={state.open}
      title={state.title}
      message={state.message}
      tone={state.tone}
      confirmLabel={state.confirmLabel}
      onConfirm={() => { close(); state.onConfirm?.(); }}
      onCancel={close}
    />
  );
  return { ask, dialog };
}
