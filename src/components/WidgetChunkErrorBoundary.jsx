import { Component } from 'react';
import { i18n } from '../i18n';

export class WidgetChunkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('[widget-chunk] load failed', error);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      const label = i18n.t('common.retry', { defaultValue: 'Try again' });
      return (
        <div role="alert" style={{ position: 'fixed', zIndex: 10050, bottom: '5rem', right: '1rem' }}>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry?.();
            }}
          >
            {label}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}