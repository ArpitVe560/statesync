import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { Badge, buttonClass, Empty } from '../components/ui'
import { db } from '../lib/db'
import { EMPTY, merge } from '../lib/merge'
import { plural } from '../lib/util'
import { useApp } from '../store/app'

export default function Conflicts() {
  const uid = useApp((s) => s.user!.id)
  const recs = useLiveQuery(() => db.recs.where('uid').equals(uid).filter((r) => !!r.conflict || r.gone).toArray(), [uid])
  return (
    <>
      <h1 className="text-3xl font-semibold">Conflicts</h1>
      <p className="mt-1 max-w-xl text-mute">When two devices change the same thing, both versions are kept here until you choose.</p>
      <div className="mt-6">
        {recs && !recs.length && <Empty title="No conflicts">Changes to different widgets or fields are combined automatically.</Empty>}
        {!!recs?.length && (
          <ul className="panel divide-y divide-line">
            {recs.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.doc.title || 'Untitled workspace'}</p>
                  <p className="text-sm text-mute">
                    {r.conflict
                      ? `${plural(merge(r.base ?? EMPTY, r.doc, r.conflict.doc).clashes.length, 'difference')} with ${r.conflict.lastDevice?.name ?? 'another device'}`
                      : 'Deleted on another device while you had changes'}
                  </p>
                </div>
                <Badge tone="bad">{r.conflict ? 'Needs a decision' : 'Deleted elsewhere'}</Badge>
                <Link to={r.conflict ? `/conflicts/${r.id}` : `/w/${r.id}`} className={buttonClass('primary', 'sm')}>Review</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
