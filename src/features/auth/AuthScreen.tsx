import React, { useState } from 'react'
import { KeyRound, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { api, type RegistrationMode, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

interface AuthScreenProps {
  initialized: boolean
  registrationMode: RegistrationMode
  onAuthenticated: (user: User) => void
}

export function AuthScreen({ initialized, registrationMode, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'setup' | 'register' | 'invite'>(initialized ? 'login' : 'setup')
  const [email, setEmail] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [password, setPassword] = useState('')
  const [inviteToken, setInviteToken] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'setup') {
        const res = await api.auth.setup({ email, firstName, lastName, password })
        onAuthenticated(res.user)
      } else if (mode === 'register') {
        const res = await api.auth.register({ email, firstName, lastName, password })
        onAuthenticated(res.user)
      } else if (mode === 'invite') {
        const res = await api.auth.acceptInvite({ token: inviteToken, firstName, lastName, password })
        onAuthenticated(res.user)
      } else {
        const res = await api.auth.login({ email, password })
        onAuthenticated(res.user)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 bg-background overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          maskImage: 'radial-gradient(ellipse 60% 55% at 50% 45%, black 15%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse 60% 55% at 50% 45%, black 15%, transparent 80%)',
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-[420px] w-[640px] rounded-full blur-3xl opacity-20"
        style={{
          background:
            'radial-gradient(circle at 40% 50%, var(--primary), transparent 60%), radial-gradient(circle at 65% 55%, var(--bayou), transparent 65%)',
        }}
      />

      <Card className="relative w-full max-w-md shadow-2xl shadow-black/50 border-border/80 bg-card/95 backdrop-blur-sm">
        <CardHeader className="space-y-4 text-center items-center">
          <div className="flex flex-col items-center gap-2.5">
            <img src="/logo.png" alt="JumbaLiar" className="h-12 w-12 object-contain" />
            <CardTitle className="text-2xl font-semibold tracking-tight">JumbaLiar</CardTitle>
          </div>

          {mode === 'setup' ? (
            <div className="w-full text-left rounded-lg border border-border bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
              <div className="font-semibold text-foreground">First-run setup</div>
              <p>Create the initial Admin account to configure your workspace.</p>
            </div>
          ) : registrationMode === 'invite_only' ? (
            <Tabs value={mode} onValueChange={(v) => setMode(v as 'login' | 'invite')} className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="login" className="text-xs gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" /> Sign in
                </TabsTrigger>
                <TabsTrigger value="invite" className="text-xs gap-1.5">
                  <UserPlus className="h-3.5 w-3.5" /> Accept invite
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : registrationMode === 'open' ? (
            <Tabs value={mode} onValueChange={(v) => setMode(v as 'login' | 'register' | 'invite')} className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="login" className="text-xs">
                  Sign in
                </TabsTrigger>
                <TabsTrigger value="register" className="text-xs">
                  Register
                </TabsTrigger>
                <TabsTrigger value="invite" className="text-xs">
                  Invite
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'invite' && (
              <div className="space-y-1.5">
                <Label htmlFor="invite-token">Invite token</Label>
                <Input
                  id="invite-token"
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  placeholder="Paste the invite token from your admin"
                  required
                />
              </div>
            )}

            {mode !== 'invite' && (
              <div className="space-y-1.5">
                <Label htmlFor="auth-email">Email</Label>
                <Input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.dev"
                  required
                />
              </div>
            )}

            {(mode === 'setup' || mode === 'register' || mode === 'invite') && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="first-name">First name</Label>
                  <Input id="first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="last-name">Last name</Label>
                  <Input id="last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="auth-password">Password</Label>
              <Input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? '••••••••' : 'At least 8 characters'}
                minLength={mode === 'login' ? 1 : 8}
                required
              />
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy
                ? 'Working...'
                : mode === 'setup'
                  ? 'Create Admin account'
                  : mode === 'register'
                    ? 'Create account'
                    : mode === 'invite'
                      ? 'Join JumbaLiar'
                      : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
