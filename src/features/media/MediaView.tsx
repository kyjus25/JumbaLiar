import React, { useState } from 'react'
import { Copy, Image as ImageIcon, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { api, type MediaAsset } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatBytes } from '@/lib/utils'

interface MediaViewProps {
  media: MediaAsset[]
  canEdit: boolean
  onRefresh: () => Promise<void>
}

export function MediaView({ media, canEdit, onRefresh }: MediaViewProps) {
  const [uploading, setUploading] = useState(false)

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      await api.media.upload(file)
      await onRefresh()
      toast.success(`Uploaded ${file.name}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  async function handleDelete(id: string) {
    await api.media.remove(id)
    await onRefresh()
    toast.success('Image deleted.')
  }

  function copyUrl(asset: MediaAsset) {
    navigator.clipboard.writeText(`${window.location.origin}${asset.url}`)
    toast.success('Image URL copied to clipboard.')
  }

  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Media Assets</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Host images safely at <code className="text-foreground">/uploads/*</code> for use in mock API responses.
            </p>
          </div>
          {canEdit && (
            <Button asChild disabled={uploading}>
              <label className="cursor-pointer">
                <Upload className="h-4 w-4" />
                {uploading ? 'Uploading...' : 'Upload image'}
                <input type="file" accept="image/*" onChange={handleUpload} className="hidden" disabled={uploading} />
              </label>
            </Button>
          )}
        </div>

        {media.length === 0 ? (
          <div className="w-full rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
            <ImageIcon className="h-8 w-8 mx-auto text-primary/80" />
            <div className="font-semibold text-base">No media assets yet</div>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Upload images to host them safely at <code className="text-foreground">/uploads/*</code> for your mock API responses.
            </p>
            {canEdit && (
              <div className="pt-1">
                <Button asChild disabled={uploading}>
                  <label className="cursor-pointer">
                    <Upload className="h-4 w-4" />
                    {uploading ? 'Uploading...' : 'Upload your first image'}
                    <input type="file" accept="image/*" onChange={handleUpload} className="hidden" disabled={uploading} />
                  </label>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {media.map((asset) => (
              <Card key={asset.id} className="py-0 overflow-hidden">
                <div className="h-40 bg-muted flex items-center justify-center overflow-hidden">
                  <img src={asset.url} alt={asset.originalName} className="max-h-full max-w-full object-contain" />
                </div>
                <CardContent className="p-3 space-y-2">
                  <div className="text-xs font-medium truncate" title={asset.originalName}>
                    {asset.originalName}
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground">
                    {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
                    {formatBytes(asset.sizeBytes)}
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <Button size="sm" variant="outline" onClick={() => copyUrl(asset)}>
                      <Copy className="h-3.5 w-3.5" /> Copy URL
                    </Button>
                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(asset.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
