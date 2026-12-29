import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = error?.message || '發生未預期的應用程式錯誤。';
    try {
      const parsed = JSON.parse(friendly) as { error?: string; operationType?: string };
      if (parsed && typeof parsed.error === 'string') {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? '權限不足：目前登入帳號沒有存取此管理資料的權限。 / Insufficient permissions for this admin action.'
          : parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8F7FA] p-6 text-[#202331]">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-lg">
            <div className="bg-[#151C50] px-6 py-4 text-white">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-[#EAD17C]" />
                <h1 className="font-display text-base font-bold">
                  康橋失物招領處 · 系統提示
                </h1>
              </div>
            </div>
            <div className="space-y-4 p-6">
              <p className="text-sm leading-relaxed text-[#4A4E64]">
                {this.state.message}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#69056E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4E0352]"
              >
                <RefreshCw className="h-4 w-4" />
                <span>重新整理頁面 / Reload Page</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
