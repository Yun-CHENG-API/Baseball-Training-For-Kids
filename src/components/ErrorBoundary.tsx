import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = '页面加载遇到意外异常，本地训练记录仍然安全保留。';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
      };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('permission')) {
          readable = '云端权限校验未通过，请重新登录 Google 账号后重试同步。';
        } else {
          readable = `云端同步异常：${parsed.error}`;
        }
      }
    } catch {
      if (error.message && error.message.length < 120) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] w-full bg-light-surface text-light-on-surface flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-3xl p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF2F0] text-[#AF2900] mx-auto flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-headline text-lg font-extrabold text-light-on-surface">
                钻石棒球俱乐部暂时遇到一点小问题
              </h1>
              <p className="text-xs leading-relaxed text-light-on-surface-variant">
                {this.state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="w-full min-h-[44px] rounded-2xl bg-light-primary text-light-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              <RotateCcw className="w-4 h-4" />
              <span>重新载入应用</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
