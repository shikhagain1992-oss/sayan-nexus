import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('SAYAN NEXUS ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let parsedMsg = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error) {
          parsedMsg = `${parsed.operationType?.toUpperCase() || 'DATA'} error on ${parsed.path || 'workspace'}: ${parsed.error}`;
        }
      } catch {
        // Use plain message
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#060B18] p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 rounded-2xl p-8">
            <h1 className="text-xl font-bold text-[#0B1324] dark:text-white">
              Something interrupted your session
            </h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              {parsedMsg}
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  window.location.reload();
                }}
                className="px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] transition-colors"
              >
                Reload SAYAN NEXUS
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
