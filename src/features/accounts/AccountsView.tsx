import React, { useEffect, useState } from 'react'
import { Copy, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { api, type Invite, type User } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

interface AccountsViewProps {
  currentUser: User
}

export function AccountsView({ currentUser }: AccountsViewProps) {
  const [accounts, setAccounts] = useState<User[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'admin' | 'editor' | 'viewer'>('editor')
  const [latestToken, setLatestToken] = useState<string | null>(null)

  const isAdmin = currentUser.role === 'admin'

  async function load() {
    const res = await api.accounts.list()
    setAccounts(res.accounts)
    setInvites(res.invites)
  }

  useEffect(() => {
    load().catch(() => {})
  }, [])

  function openInviteDialog() {
    setEmail('')
    setRole('editor')
    setLatestToken(null)
    setInviteOpen(true)
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    try {
      const inv = await api.accounts.invite({ email, role })
      setLatestToken(inv.token)
      setEmail('')
      await load()
      toast.success('Invite token created.')
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create invite')
    }
  }

  async function handleRoleChange(id: string, nextRole: 'admin' | 'editor' | 'viewer') {
    await api.accounts.update(id, { role: nextRole })
    await load()
    toast.success('Role updated.')
  }

  async function handleDelete(id: string) {
    await api.accounts.remove(id)
    await load()
    toast.success('Account removed.')
  }

  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Team &amp; Access Control</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Invite teammates with role-based permissions: Admin, Editor, or read-only Viewer.
            </p>
          </div>
          {isAdmin && (
            <Button onClick={openInviteDialog}>
              <UserPlus className="h-4 w-4" /> Invite member
            </Button>
          )}
        </div>

        <Card className="py-0 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((acc) => (
                <TableRow key={acc.id}>
                  <TableCell className="font-medium text-sm">
                    {acc.firstName} {acc.lastName}{' '}
                    {acc.id === currentUser.id && (
                      <Badge variant="secondary" className="ml-1 text-[10px]">
                        You
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{acc.email}</TableCell>
                  <TableCell>
                    {isAdmin && acc.id !== currentUser.id ? (
                      <Select
                        value={acc.role}
                        onValueChange={(val) => handleRoleChange(acc.id, val as 'admin' | 'editor' | 'viewer')}
                      >
                        <SelectTrigger className="h-8 w-28 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">Admin</SelectItem>
                          <SelectItem value="editor">Editor</SelectItem>
                          <SelectItem value="viewer">Viewer</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant="secondary" className="capitalize">
                        {acc.role}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {isAdmin && acc.id !== currentUser.id && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(acc.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        {isAdmin && invites.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-semibold">Pending Invites ({invites.length})</h2>
            <Card className="py-0 overflow-hidden">
              <Table>
                <TableBody>
                  {invites.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="font-mono text-xs">{inv.email}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="capitalize">
                          {inv.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            navigator.clipboard.writeText(inv.token)
                            toast.success('Invite token copied.')
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" /> Copy token
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>
        )}
      </div>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite team member</DialogTitle>
            <DialogDescription>
              Generate a one-time invite token they can paste on the Sign In screen.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleInvite} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@company.dev"
                required
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={role} onValueChange={(val) => setRole(val as 'admin' | 'editor' | 'viewer')}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin — full access &amp; user management</SelectItem>
                  <SelectItem value="editor">Editor — manage Types, Endpoints &amp; Apps</SelectItem>
                  <SelectItem value="viewer">Viewer — read-only workbench &amp; docs</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {latestToken && (
              <div className="rounded-lg border border-okra/30 bg-okra/10 p-3 space-y-2 text-xs">
                <div className="font-semibold text-okra">Invite token created — share with your teammate:</div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono truncate text-foreground">{latestToken}</code>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard.writeText(latestToken)
                      toast.success('Invite token copied.')
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </Button>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setInviteOpen(false)}>
                Close
              </Button>
              <Button type="submit">Generate invite</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
