import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { LockKeyhole } from 'lucide-react'

import { MeetlyLoader } from '@/shared/components/MeetlyLoader'
import { Button, Input, Label } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminRequests } from '../api'
import { useAdminSession } from '../store'

export function AdminLogin() {
  const t = useT()
  const signIn = useAdminSession((s) => s.signIn)
  const [password, setPassword] = useState('')

  const login = useMutation({
    mutationFn: () => adminRequests.login(password),
    onSuccess: (result) => {
      setPassword('')
      signIn(result.accessToken, result.expiresAt)
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (password && !login.isPending) login.mutate()
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-card text-brand shadow-soft ring-1 ring-foreground/5">
            <LockKeyhole className="size-5" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">{t('admin.login.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('admin.login.hint')}</p>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="admin-password">{t('common.password')}</Label>
          <Input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            maxLength={200}
            autoFocus
            required
            aria-invalid={login.isError || undefined}
          />
          {login.isError && (
            <p role="alert" className="text-sm text-destructive">
              {adminErrorMessage(login.error)}
            </p>
          )}
        </div>

        <Button type="submit" size="lg" disabled={!password || login.isPending}>
          {login.isPending && <MeetlyLoader size="xs" tone="current" decorative />}
          {login.isPending ? t('admin.login.pending') : t('admin.login.submit')}
        </Button>
      </form>
    </div>
  )
}
