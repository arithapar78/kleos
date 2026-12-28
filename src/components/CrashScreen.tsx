import { Component, type ReactNode } from 'react'

// Phase 22, Feature 53.2: what shows if a screen breaks, instead of a blank
// page. React only offers this to class components, so this is the one class
// in the app. Nothing is reported anywhere.
export default class CrashScreen extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  render() {
    if (!this.state.broken) return this.props.children
    return (
      <div role="alert" className="mx-auto flex max-w-lg flex-col items-center gap-4 px-6 pt-24 text-center">
        <img src="/logo-mark.png" alt="" width="80" height="80" className="h-20 w-20 rounded-2xl" />
        <h1 className="text-2xl">Something broke</h1>
        <p className="text-ink/75">Everything you saved is still on this phone. Reloading usually fixes it.</p>
        <button type="button" onClick={() => location.reload()} className="min-h-12 w-full rounded-2xl bg-accent px-4 font-bold text-accent-on">Reload</button>
      </div>
    )
  }
}
