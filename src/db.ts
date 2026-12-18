import Dexie, { type Table } from 'dexie'

export interface Tata {
  id?: number
  uuid: string
  remoteId?: number
  nom: string
  prenom: string
  telephone?: string
  sync_status?: 'pending' | 'synced'
}

export interface SeanceLocal {
  uuid: string
  date_seance: string
  titre_seance: string
  theme_cours: string
  verset_cle?: string
  effectif_garcons: number
  effectif_filles: number
  effectif_total: number
  montant_dime: number
  montant_offrande: number
  tata_ids: number[]
  sync_status: 'pending' | 'synced'
  updated_at: string
}

class SalleVipDB extends Dexie {
  tatas!: Table<Tata, number>
  seances!: Table<SeanceLocal, string>

  constructor() {
    super('SalleVipDB')
    this.version(2).stores({
      tatas: '++id, &uuid, remoteId, nom, prenom, sync_status',
      seances: 'uuid, date_seance, sync_status',
    })
  }
}

export const db = new SalleVipDB()