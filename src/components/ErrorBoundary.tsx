import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';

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
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled UI ErrorBoundary caught error:', error, info?.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.href = '/feed';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[70vh] w-full items-center justify-center px-5 py-12">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
              <AlertTriangle size={24} />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground">Something went wrong</h2>
              <p className="text-xs text-muted-foreground">
                This screen hit an unexpected error. Your data is safe — try reloading or going back to the Feed.
              </p>
            </div>
            {import.meta.env.DEV && this.state.errorMessage && (
              <p className="rounded-lg bg-muted p-2.5 text-left font-mono text-[11px] text-muted-foreground break-words">
                {this.state.errorMessage}
              </p>
            )}
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={this.handleGoHome} className="gap-1.5 rounded-xl">
                <Home size={14} />
                Go to Feed
              </Button>
              <Button size="sm" onClick={this.handleReload} className="gap-1.5 rounded-xl">
                <RefreshCw size={14} />
                Reload App
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
