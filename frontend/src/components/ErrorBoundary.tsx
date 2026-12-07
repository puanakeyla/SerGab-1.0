import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode; /** Tampilan ringkas di dalam layout (nav tetap terlihat). */ dalamHalaman?: boolean }
type State = { error: Error | null }

/**
 * Penangkap galat render global: satu komponen rusak tidak membuat seluruh layar putih.
 * Dipasang di App (seluruh aplikasi) dan AppLayout (per halaman, di-reset saat pindah rute).
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[SerGab] Galat tampilan', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div role="alert" className={`flex items-center justify-center px-6 ${this.props.dalamHalaman ? 'py-20' : 'min-h-screen bg-surface'}`}>
        <div className="panel max-w-md p-8 text-center">
          <div aria-hidden className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-danger-bg text-2xl text-danger">!</div>
          <h1 className="text-lg font-bold text-primary-dark">Halaman ini mengalami gangguan</h1>
          <p className="mt-2 text-sm text-slate-500">Data Anda di server aman. Coba muat ulang; bila terus terjadi, laporkan ke admin beserta keterangan di bawah.</p>
          <details className="mt-4 text-left text-xs text-muted">
            <summary className="cursor-pointer font-semibold">Keterangan teknis</summary>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-surface p-2">{error.message}</pre>
          </details>
          <div className="mt-6 flex justify-center gap-2">
            <button type="button" className="btn btn-ghost border border-border" onClick={() => this.setState({ error: null })}>Coba lagi</button>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Muat ulang halaman</button>
          </div>
        </div>
      </div>
    )
  }
}
