import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import { MeetlyLoader } from '@/shared/components/MeetlyLoader'
import { Button, Input, Label } from '@/shared/components/ui'
import { useT, type MessageKey } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests, type SecuritySettings } from '../api'
import { Loading, Note, Section } from '../components/Bits'

type NumberKey = {
  [K in keyof SecuritySettings]: SecuritySettings[K] extends number ? K : never
}[keyof SecuritySettings]

/** Mỗi luật: ngưỡng số lần và cửa sổ thời gian (phút) */
const RULES: { label: MessageKey; hint: MessageKey; count: NumberKey; window: NumberKey }[] = [
  { label: 'admin.rule.authBruteForce', hint: 'admin.settings.authHint', count: 'authFailures', window: 'authWindowMinutes' },
  { label: 'admin.rule.codeEnumeration', hint: 'admin.settings.notFoundHint', count: 'notFound', window: 'notFoundWindowMinutes' },
  { label: 'admin.settings.distinctCodes', hint: 'admin.settings.distinctCodesHint', count: 'distinctCodes', window: 'distinctCodesWindowMinutes' },
  { label: 'admin.rule.rateLimited', hint: 'admin.settings.rateLimitedHint', count: 'rateLimited', window: 'rateLimitedWindowMinutes' },
]

export function SettingsPage() {
  const t = useT()
  const settings = useQuery({ queryKey: adminKeys.settings, queryFn: adminRequests.settings })

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('admin.settings.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('admin.settings.subtitle')}</p>
      </div>
      {settings.isPending && <Loading />}
      {settings.error && <Note tone="error">{adminErrorMessage(settings.error)}</Note>}
      {settings.data && (
        // Lưu xong thì dựng lại form từ giá trị server đã chuẩn hoá
        <SettingsForm
          key={JSON.stringify(settings.data.settings)}
          initial={settings.data.settings}
          discordConfigured={settings.data.discordConfigured}
        />
      )}
    </div>
  )
}

function SettingsForm({ initial, discordConfigured }: { initial: SecuritySettings; discordConfigured: boolean }) {
  const t = useT()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<SecuritySettings>(initial)
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)

  const save = useMutation({
    mutationFn: () => adminRequests.saveSettings(draft),
    onSuccess: (result) => {
      toast.success(t('admin.settings.saved'))
      queryClient.setQueryData(adminKeys.settings, result)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] })
    },
    onError: (error) => toast.error(adminErrorMessage(error)),
  })
  const test = useMutation({
    mutationFn: adminRequests.testDiscord,
    onSuccess: () => toast.success(t('admin.settings.testSent')),
    onError: (error) => toast.error(adminErrorMessage(error)),
  })

  const setNumber = (key: NumberKey, value: string) => setDraft((current) => ({ ...current, [key]: Number(value) || 0 }))
  const setFlag = (key: 'detectScanners' | 'notifyWarnings' | 'dailyDigest', value: boolean) =>
    setDraft((current) => ({ ...current, [key]: value }))

  function submit(event: FormEvent) {
    event.preventDefault()
    if (dirty && !save.isPending) save.mutate()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-12">
      <Section title={t('admin.settings.mode')}>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">{t('admin.settings.mode')}</legend>
          {(['Observe', 'Enforce'] as const).map((mode) => (
            <label
              key={mode}
              className={cn(
                'flex cursor-pointer gap-3 rounded-2xl border bg-card p-4 transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
                draft.mode === mode ? 'border-brand' : 'hover:border-foreground/25',
              )}
            >
              <input
                type="radio"
                name="mode"
                value={mode}
                checked={draft.mode === mode}
                onChange={() => setDraft((current) => ({ ...current, mode }))}
                className="mt-1 accent-[var(--brand)]"
              />
              <span className="flex flex-col gap-1">
                <span className="font-medium">{mode === 'Observe' ? t('admin.settings.observe') : t('admin.settings.enforce')}</span>
                <span className="text-sm text-muted-foreground">
                  {mode === 'Observe' ? t('admin.settings.observeHint') : t('admin.settings.enforceHint')}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      </Section>

      <Section title={t('admin.settings.rules')}>
        <div className="flex flex-col divide-y divide-border/60">
          {RULES.map((rule) => (
            <div key={rule.count} className="grid gap-3 py-4 first:pt-0 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <p className="font-medium">{t(rule.label)}</p>
                <p className="text-sm text-muted-foreground">{t(rule.hint)}</p>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <NumberInput id={rule.count} value={draft[rule.count]} onChange={(value) => setNumber(rule.count, value)} label={t('admin.settings.times')} />
                <span className="text-muted-foreground">{t('admin.settings.within')}</span>
                <NumberInput id={rule.window} value={draft[rule.window]} onChange={(value) => setNumber(rule.window, value)} label={t('admin.settings.minutes')} />
              </div>
            </div>
          ))}
          <div className="grid gap-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <p className="font-medium">{t('admin.rule.serverErrors')}</p>
              <p className="text-sm text-muted-foreground">{t('admin.settings.serverErrorsHint')}</p>
            </div>
            <NumberInput
              id="serverErrorsPerMinute"
              value={draft.serverErrorsPerMinute}
              onChange={(value) => setNumber('serverErrorsPerMinute', value)}
              label={t('admin.settings.perMinute')}
            />
          </div>
          <Toggle
            checked={draft.detectScanners}
            onChange={(value) => setFlag('detectScanners', value)}
            label={t('admin.rule.scanner')}
            hint={t('admin.settings.scannerHint')}
          />
        </div>
      </Section>

      <Section title={t('admin.settings.blocking')}>
        <p className="-mt-2 text-sm text-muted-foreground">{t('admin.settings.blockingHint')}</p>
        <div className="flex flex-wrap gap-4">
          {draft.blockMinutes.slice(0, 3).map((minutes, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Label htmlFor={`block-${index}`}>{t('admin.settings.offense', { count: index + 1 })}</Label>
              <NumberInput
                id={`block-${index}`}
                value={minutes}
                onChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    blockMinutes: current.blockMinutes.map((item, position) => (position === index ? Number(value) || 0 : item)),
                  }))
                }
                label={t('admin.settings.minutes')}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section
        title={t('admin.settings.discord')}
        action={
          <Button type="button" variant="outline" size="sm" disabled={!discordConfigured || test.isPending} onClick={() => test.mutate()}>
            <Send aria-hidden="true" />
            {t('admin.settings.sendTest')}
          </Button>
        }
      >
        <p className={cn('-mt-2 text-sm', discordConfigured ? 'text-muted-foreground' : 'text-highlight')}>
          {discordConfigured ? t('admin.settings.discordReady') : t('admin.settings.discordMissing')}
        </p>
        <div className="flex flex-col divide-y divide-border/60">
          <div className="grid gap-3 pb-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <p className="font-medium">{t('admin.settings.cooldown')}</p>
              <p className="text-sm text-muted-foreground">{t('admin.settings.cooldownHint')}</p>
            </div>
            <NumberInput
              id="alertCooldownMinutes"
              value={draft.alertCooldownMinutes}
              onChange={(value) => setNumber('alertCooldownMinutes', value)}
              label={t('admin.settings.minutes')}
            />
          </div>
          <Toggle
            checked={draft.notifyWarnings}
            onChange={(value) => setFlag('notifyWarnings', value)}
            label={t('admin.settings.notifyWarnings')}
            hint={t('admin.settings.notifyWarningsHint')}
          />
          <Toggle
            checked={draft.dailyDigest}
            onChange={(value) => setFlag('dailyDigest', value)}
            label={t('admin.settings.dailyDigest')}
            hint={t('admin.settings.dailyDigestHint')}
          />
        </div>
      </Section>

      <div className="surface-glass sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-border/60 px-4 py-3">
        {dirty && <span className="mr-auto text-sm text-muted-foreground">{t('admin.settings.unsaved')}</span>}
        <Button type="button" variant="outline" disabled={!dirty || save.isPending} onClick={() => setDraft(initial)}>
          {t('admin.settings.reset')}
        </Button>
        <Button type="submit" disabled={!dirty || save.isPending}>
          {save.isPending && <MeetlyLoader size="xs" tone="current" decorative />}
          {save.isPending ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </form>
  )
}

function NumberInput({ id, value, onChange, label }: { id: string; value: number; onChange: (value: string) => void; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-20 text-right tabular-nums"
        aria-label={label}
      />
      <span className="text-sm text-muted-foreground">{label}</span>
    </span>
  )
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint: string }) {
  return (
    <label className="grid cursor-pointer gap-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 accent-[var(--brand)]"
      />
    </label>
  )
}
