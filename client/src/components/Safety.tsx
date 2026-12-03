import { Component, type ReactNode } from 'react'
import { Button } from './ui'

/** If the interface ever crashes, say that the work is safe and offer a way back. */
export class Safety extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError = (error: Error) => ({ error })
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-2xl font-semibold">Something broke on this screen</h1>
        <p className="mt-2 text-mute">Your work is saved on this device. Reload to continue where you were.</p>
        <p className="mt-2 font-mono text-xs text-mute">{this.state.error.message}</p>
        <Button look="primary" className="mt-5" onClick={() => location.reload()}>Reload</Button>
      </div>
    )
  }
}
