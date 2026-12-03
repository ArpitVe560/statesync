import type { Kind } from '../lib/types'
import { KINDS } from '../lib/widgets'
import { addWidget } from './actions'

/** Rail on wide screens, bottom bar on phones. */
export function Toolbar() {
  return (
    <nav aria-label="Add widget" className="order-last flex shrink-0 gap-1 overflow-x-auto border-t border-line bg-surface p-1.5 sm:order-first sm:flex-col sm:overflow-y-auto sm:border-t-0 sm:border-r">
      {(Object.keys(KINDS) as Kind[]).map((k) => {
        const { icon: Icon, name } = KINDS[k]
        return (
          <button key={k} type="button" aria-label={`Add ${name}`} title={`Add ${name.toLowerCase()}`} onClick={() => addWidget(k)} className="flex min-w-0 flex-1 flex-col sm:w-[4.25rem] sm:flex-none items-center gap-1 rounded-lg py-2 text-[11px] font-medium text-mute transition hover:bg-sunken hover:text-ink">
            <Icon className="size-5" />
            {name.replace(' list', 's')}
          </button>
        )
      })}
    </nav>
  )
}
