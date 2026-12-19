import { MaterialIcon } from '../components/MaterialIcon'
import { useAuth } from '../context/useAuth'

export function CreatorPage() {
  const { isAnonymous, isAdmin } = useAuth()
  const mode = isAnonymous
    ? {
        label: 'Judge Demo · Local-only preview',
        description:
          'This session is read-only. Local preview actions will be added in a later phase.',
        icon: 'visibility',
      }
    : isAdmin
      ? {
          label: 'Admin reviewer',
          description:
            'Admin moderation controls will be connected in a later phase.',
          icon: 'verified_user',
        }
      : {
          label: 'Signed-in contributor',
          description:
            'Contributor submissions and pending moderation will be connected in a later phase.',
          icon: 'edit_note',
        }

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="edit_note" className="text-[17px]" />
          Creator workspace
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          Stumble Bounty Queue
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          Contributor and review tools are intentionally deferred.
        </p>
      </header>

      <section className="border-l-[3px] border-l-brand-navy bg-paper p-4">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-label-sm font-semibold text-badge-ink">
          <MaterialIcon name={mode.icon} className="text-[17px]" />
          {mode.label}
        </span>
        <p className="mt-3 text-body-md text-ink-primary">{mode.description}</p>
        <p className="mt-2 text-body-sm text-ink-secondary">
          The live queue is not queried in Step 2. No demo bounty rows or fabricated queue counts are shown.
        </p>
      </section>

      <section className="border-y border-divider py-4">
        <h2 className="text-headline-md font-bold text-ink-primary">
          Workspace placeholder
        </h2>
        <p className="mt-2 text-body-sm text-ink-secondary">
          Creator queue reading, local-only demo previews, contributor submissions, and Admin approval controls are ready for a later phase.
        </p>
      </section>
    </div>
  )
}
