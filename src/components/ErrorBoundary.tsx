import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering issue occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('RUPANTARA ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F1E6] text-[#29251F] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#FBF8F2] border border-[#29251F]/12 p-8 space-y-4">
            <p className="text-xs tracking-widest uppercase text-[#A64B35]">RUPANTARA Recovery</p>
            <h1 className="font-serif text-3xl text-[#29251F]">Something interrupted this view</h1>
            <p className="text-sm text-[#665D52] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
              className="px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium hover:bg-[#8A3B28] transition-colors"
            >
              Return to Homepage
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
