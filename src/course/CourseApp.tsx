import React from 'react';
import { App } from './App';
import './style.css';

// Gluck entry point for the Herr Abdul-rahman course (Phase 1).
//
// Contract with the parent portal wrapper (worker W2): the wrapper sets
// window.__ER4_COURSE BEFORE lazy-importing this module, then renders
// <CourseApp /> with no required props. The course styles load only with
// this lazy chunk, and are scoped to .dg-app so they never restyle the
// host page.
class CourseBoundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
    state = { err: null as string | null };
    static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.stack || e).slice(0, 400) }; }
    render() {
        if (this.state.err) return <div style={{ padding: 16 }}><p>Something went wrong. Reload the page.</p><pre style={{ fontSize: 11, whiteSpace: 'pre-wrap' }}>{this.state.err}</pre></div>;
        return this.props.children;
    }
}

export default function CourseApp() {
    return <CourseBoundary><App /></CourseBoundary>;
}
