'use client'
import { useEffect, useState } from 'react'
import { Button, toast, useAuth, useConfig, useDocumentInfo } from '@payloadcms/ui'

async function post(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'POST', credentials: 'include' })
    return res.ok
  } catch {
    return false
  }
}

/**
 * "ล้างแคชหน้าเว็บ" beside Save/Publish (src/endpoints/clear-cache.ts).
 * Refreshes this document's page and the lists it appears in on the website.
 */
export function ClearCacheButton() {
  const { id, collectionSlug } = useDocumentInfo()
  const { config } = useConfig()
  const [busy, setBusy] = useState(false)
  if (!id || !collectionSlug) return null

  const run = async () => {
    setBusy(true)
    const ok = await post(`${config.routes.api}/${collectionSlug}/${id}/clear-cache`)
    setBusy(false)
    if (ok) toast.success('ล้างแคชแล้ว หน้าเว็บที่เกี่ยวข้องจะแสดงข้อมูลล่าสุดในการเปิดครั้งถัดไป')
    else toast.error('ล้างแคชไม่สำเร็จ ลองใหม่อีกครั้ง')
  }

  return (
    <Button buttonStyle="secondary" size="medium" margin={false} disabled={busy} onClick={run}
      tooltip="ล้างแคชหน้านี้และหน้ารวมข่าวที่เกี่ยวข้องบนเว็บ (ไม่บันทึกการแก้ไข)">
      {busy ? 'กำลังล้าง…' : 'ล้างแคชหน้าเว็บ'}
    </Button>
  )
}

/**
 * Dashboard box, admins only: clears every CMS page on the website. Two
 * clicks (no browser dialog) so it is not pressed by accident.
 */
export function ClearAllCache() {
  const { user } = useAuth()
  const { config } = useConfig()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)

  // Disarm if the second click doesn't come soon.
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 5000)
    return () => clearTimeout(t)
  }, [armed])

  if ((user as { role?: string } | null)?.role !== 'admin') return null

  const run = async () => {
    if (!armed) return setArmed(true)
    setArmed(false)
    setBusy(true)
    const ok = await post(`${config.routes.api}/clear-cache`)
    setBusy(false)
    if (ok) toast.success('ล้างแคชทั้งเว็บแล้ว')
    else toast.error('ล้างแคชไม่สำเร็จ ลองใหม่อีกครั้ง')
  }

  return (
    <div style={{ marginBottom: 'var(--base)', padding: 'calc(var(--base) * 0.75)', border: '1px solid var(--theme-elevation-150)', borderRadius: 'var(--style-radius-m)' }}>
      <strong>ล้างแคชทั้งเว็บ</strong>
      <p style={{ margin: '0.25rem 0 0.75rem', color: 'var(--theme-elevation-600)' }}>
        ปกติไม่ต้องใช้: เผยแพร่หรือแก้ข่าวแล้วระบบล้างหน้าที่เกี่ยวข้องให้เอง ใช้เมื่อหน้าเว็บค้างหลายหน้า
        หรือหลังแก้เมนูหรือโครงเว็บ ทุกหน้าจะสร้างใหม่ตอนมีคนเปิด จึงไม่ควรกดบ่อย
      </p>
      <Button buttonStyle={armed ? 'error' : 'secondary'} size="small" margin={false} disabled={busy} onClick={run}>
        {busy ? 'กำลังล้าง…' : armed ? 'กดอีกครั้งเพื่อยืนยัน' : 'ล้างแคชทั้งเว็บ'}
      </Button>
    </div>
  )
}
