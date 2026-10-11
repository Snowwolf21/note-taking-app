'use client';

import React, { Component, type ReactNode } from 'react';
import { AlertCircle, Copy, RotateCcw, Check } from 'lucide-react';
import { toast } from '@/store/useToastStore';

interface Props {
  children: ReactNode;
  fallbackRawContent?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  copied: boolean;
}

export class EditorErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, copied: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, copied: false };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[EditorErrorBoundary] Caught rendering error in NoteEditor:', error, errorInfo);
  }

  handleCopyRaw = async () => {
    if (!this.props.fallbackRawContent) return;
    try {
      await navigator.clipboard.writeText(this.props.fallbackRawContent);
      this.setState({ copied: true });
      toast.success('Raw note content copied to clipboard');
      setTimeout(() => this.setState({ copied: false }), 2500);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  handleReset = () => {
    this.setState({ hasError: false, error: null, copied: false });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-(--bg-main) space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-sm">
            <AlertCircle className="w-7 h-7" />
          </div>

          <div className="space-y-1.5 max-w-sm">
            <h3 className="text-base font-bold text-(--text-main)">Editor Display Error</h3>
            <p className="text-xs text-(--text-muted) leading-relaxed">
              A problem occurred while rendering this note. Your raw text is preserved and can be copied below.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              onClick={this.handleReset}
              className="py-2 px-3.5 bg-(--primary) text-(--primary-contrast) text-xs font-bold rounded-xl btn-interactive focus-ring flex items-center space-x-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Render</span>
            </button>

            {this.props.fallbackRawContent && (
              <button
                onClick={this.handleCopyRaw}
                className="py-2 px-3.5 bg-(--bg-surface) hover:bg-(--bg-surface-hover) border border-(--border-color) text-(--text-main) text-xs font-semibold rounded-xl transition-colors flex items-center space-x-1.5"
              >
                {this.state.copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-(--text-muted)" />
                    <span>Copy Raw Text</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
