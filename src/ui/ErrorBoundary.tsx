import { Component, useState, type ReactNode } from 'react';
import { crashReport } from './game/crashReport.ts';

const Crashed = ({ error }: { error: unknown }) => {
  const [message, setMessage] = useState('');
  const [reportText, setReportText] = useState<string | null>(null);
  const copyReport = async () => {
    const report = crashReport(error);
    try {
      await navigator.clipboard.writeText(report);
      setMessage('Bug report copied. It holds the seed and every move.');
    } catch {
      setReportText(report);
      setMessage('The clipboard is blocked. Copy the text below instead.');
    }
  };
  return (
    <main className="crashed">
      <h1>Something went wrong</h1>
      <p role="alert">
        This screen could not be drawn. Your saved game is still there, and you can go on with it
        from the start screen.
      </p>
      <div className="ask-answers">
        {/* Loading the page again also ends whatever was still running. */}
        <button type="button" className="block block-primary" onClick={() => location.reload()}>
          Go to the start screen
        </button>
        <button type="button" className="block" onClick={() => void copyReport()}>
          Copy bug report
        </button>
      </div>
      <p className="menu-message" role="status">
        {message}
      </p>
      {reportText && (
        <textarea
          readOnly
          rows={5}
          aria-label="Bug report"
          value={reportText}
          onFocus={(event) => event.target.select()}
        />
      )}
    </main>
  );
};

/** Shows a way out instead of a blank page when a screen fails to draw. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Unknown error') };
  }

  override render() {
    return this.state.error === null ? this.props.children : <Crashed error={this.state.error} />;
  }
}
