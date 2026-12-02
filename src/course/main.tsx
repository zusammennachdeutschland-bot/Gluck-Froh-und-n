import React from 'react';
import { createRoot } from 'react-dom/client';
import { FileRouter } from './shim';
import { App } from './App';
import './style.css';

class Boundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
    state = { err: null as string | null };
    static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.stack || e).slice(0, 400) }; }
    render() {
        if (this.state.err) return <div style={{ padding: 16 }}><p>Something went wrong. Reload the page.</p><pre id="dg-err" style={{ fontSize: 11, whiteSpace: 'pre-wrap' }}>{this.state.err}</pre></div>;
        return this.props.children;
    }
}

createRoot(document.getElementById('root')!).render(<Boundary><FileRouter><App /></FileRouter></Boundary>);
