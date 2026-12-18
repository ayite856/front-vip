import axios from 'axios'
import { db, type SeanceLocal, type Tata } from '../db'

const API_URL = 'http://127.0.0.1:8000/api'

interface RemoteTata {
  id: number
  uuid: string | null
  nom: string
  prenom: string
  telephone: string | null
}

interface SyncSeancesResponse {
  synced_uuids?: string[]
}

export async function seedTatasIfEmpty(): Promise<void> {
  // Aucune donnée fictive : les tatas sont saisies directement depuis l'interface.
}

export async function syncTatasWithLaravel(): Promise<void> {
  if (!navigator.onLine) return

  // 1. Envoyer les tatas locales non synchronisées
  const pendingTatas = await db.tatas.where('sync_status').equals('pending').toArray()
  for (const tata of pendingTatas) {
    const res = await axios.post<{ id: number }>(`${API_URL}/tatas`, {
      uuid: tata.uuid,
      nom: tata.nom,
      prenom: tata.prenom,
      telephone: tata.telephone || null,
      actif: true,
    })

    if (tata.id !== undefined) {
      await db.tatas.update(tata.id, {
        remoteId: res.data.id,
        sync_status: 'synced',
      })
    }
  }

  // 2. Récupérer la liste officielle côté serveur et mettre à jour le cache local
  const { data: remoteTatas } = await axios.get<RemoteTata[]>(`${API_URL}/tatas`)

  for (const rt of remoteTatas) {
    const existing = rt.uuid
      ? await db.tatas.where('uuid').equals(rt.uuid).first()
      : undefined

    if (existing?.id !== undefined) {
      await db.tatas.update(existing.id, {
        remoteId: rt.id,
        nom: rt.nom,
        prenom: rt.prenom,
        telephone: rt.telephone ?? '',
        sync_status: 'synced',
      })
    } else {
      const payload: Tata = {
        uuid: rt.uuid ?? crypto.randomUUID(),
        remoteId: rt.id,
        nom: rt.nom,
        prenom: rt.prenom,
        telephone: rt.telephone ?? '',
        sync_status: 'synced',
      }
      await db.tatas.add(payload)
    }
  }
}

export async function syncSeancesToLaravel(): Promise<{ synced: number; error?: string }> {
  if (!navigator.onLine) {
    return { synced: 0, error: 'Pas de connexion internet.' }
  }

  const pending: SeanceLocal[] = await db.seances.where('sync_status').equals('pending').toArray()
  if (pending.length === 0) {
    return { synced: 0 }
  }

  try {
    await syncTatasWithLaravel()

    const allTatas: Tata[] = await db.tatas.toArray()
    const tataById = new Map<number, Tata>(
      allTatas
        .filter((t): t is Tata & { id: number } => t.id !== undefined)
        .map((t) => [t.id, t])
    )

    const payload = pending.map((s: SeanceLocal) => {
      const selected = s.tata_ids
        .map((id: number) => tataById.get(id))
        .filter((t): t is Tata => t !== undefined)

      return {
        ...s,
        tata_uuids: selected.map((t: Tata) => t.uuid),
        tata_remote_ids: selected
          .map((t: Tata) => t.remoteId)
          .filter((id: number | undefined): id is number => id !== undefined),
      }
    })

    const { data } = await axios.post<SyncSeancesResponse>(`${API_URL}/seances/sync`, {
      seances: payload,
    })

    const syncedUuids: string[] = data.synced_uuids ?? pending.map((s: SeanceLocal) => s.uuid)
    await db.seances.where('uuid').anyOf(syncedUuids).modify({ sync_status: 'synced' })

    return { synced: syncedUuids.length }
  } catch {
    return { synced: 0, error: 'Synchronisation impossible pour le moment.' }
  }
}