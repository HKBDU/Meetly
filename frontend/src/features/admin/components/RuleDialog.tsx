import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui'
import { MeetlyLoader } from '@/shared/components/MeetlyLoader'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests, type NewIpRule } from '../api'
import { formatMinutes } from '../format'

/** Lựa chọn thời hạn; "permanent" là vô thời hạn */
const DURATIONS = ['15', '60', '1440', '10080', 'permanent'] as const

interface RuleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Điền sẵn khi mở từ một IP cụ thể */
  initialValue?: string
  initialKind?: NewIpRule['kind']
}

export function RuleDialog({ open, onOpenChange, initialValue = '', initialKind = 'block' }: RuleDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mỗi lần mở dựng form mới để không giữ bản nháp cũ */}
        {open && <RuleForm initialValue={initialValue} initialKind={initialKind} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function RuleForm({ initialValue, initialKind, onDone }: { initialValue: string; initialKind: NewIpRule['kind']; onDone: () => void }) {
  const t = useT()
  const queryClient = useQueryClient()
  const [value, setValue] = useState(initialValue)
  const [kind, setKind] = useState<NewIpRule['kind']>(initialKind)
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>(initialKind === 'allow' ? 'permanent' : '1440')
  const [reason, setReason] = useState('')

  const save = useMutation({
    mutationFn: () =>
      adminRequests.addRule({
        value: value.trim(),
        kind,
        reason: reason.trim() || undefined,
        minutes: duration === 'permanent' ? null : Number(duration),
      }),
    onSuccess: () => {
      toast.success(kind === 'block' ? t('admin.rules.blocked', { value: value.trim() }) : t('admin.rules.allowed', { value: value.trim() }))
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
      onDone()
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!value.trim() || save.isPending) return
    save.mutate()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <DialogHeader>
        <DialogTitle>{t('admin.rules.addTitle')}</DialogTitle>
        <DialogDescription>{t('admin.rules.addHint')}</DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor="rule-value">{t('admin.rules.value')}</Label>
        <Input
          id="rule-value"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="203.0.113.7 / 198.51.100.0/24"
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          required
          autoFocus={!initialValue}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="rule-kind">{t('admin.rules.kind')}</Label>
          <Select value={kind} onValueChange={(next) => setKind(next as NewIpRule['kind'])}>
            <SelectTrigger id="rule-kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="block">{t('admin.rules.kindBlock')}</SelectItem>
              <SelectItem value="allow">{t('admin.rules.kindAllow')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="rule-duration">{t('admin.rules.duration')}</Label>
          <Select value={duration} onValueChange={(next) => setDuration(next as (typeof DURATIONS)[number])}>
            <SelectTrigger id="rule-duration" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DURATIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option === 'permanent' ? t('admin.rules.permanent') : formatMinutes(Number(option))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="rule-reason">{t('admin.rules.reason')}</Label>
        <Input
          id="rule-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t('admin.rules.reasonPlaceholder')}
          maxLength={200}
        />
      </div>

      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {adminErrorMessage(save.error)}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" variant={kind === 'block' ? 'destructive' : 'default'} disabled={save.isPending || !value.trim()}>
          {save.isPending && <MeetlyLoader size="xs" tone="current" decorative />}
          {kind === 'block' ? t('admin.rules.submitBlock') : t('admin.rules.submitAllow')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Hộp xác nhận cho thao tác không hoàn tác được (xoá event) */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onOpenChange,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  pending: boolean
  error?: string | null
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="destructive" disabled={pending} onClick={onConfirm}>
            {pending && <MeetlyLoader size="xs" tone="current" decorative />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
