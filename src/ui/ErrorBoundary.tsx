import { Component, type ErrorInfo, type ReactNode } from 'react';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly errorMessage: string | null;
}

/** Prevents uncaught UI render errors from unmounting the HUD silently. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { errorMessage: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      errorMessage: error instanceof Error ? error.message : 'Unexpected interface error',
    };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[Draftline UI ErrorBoundary]', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.errorMessage === null) return this.props.children;
    return (
      <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6">
        <CicPanel tone="hostile" className="w-full max-w-md space-y-3 p-5">
          <div className="cic-title text-base font-bold text-red-300">TACTICAL INTERFACE FAULT</div>
          <p className="text-xs text-slate-300">
            The command UI encountered an unexpected error: <span className="font-mono text-red-200">{this.state.errorMessage}</span>
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <CicButton size="sm" variant="primary" onClick={() => window.location.reload()}>
              Reload Interface
            </CicButton>
          </div>
        </CicPanel>
      </div>
    );
  }
}
