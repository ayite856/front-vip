import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { db, type SeanceLocal, type Tata } from './db'
import {
  seedTatasIfEmpty,
  syncSeancesToLaravel,
  syncTatasWithLaravel,
} from './services/sync'
import './App.css'

const formatMoney = (value: number) =>
  new Intl.NumberFormat('fr-FR').format(value) + ' FCFA'

function App() {
  const [tatas, setTatas] = useState<Tata[]>([])
  const [seances, setSeances] = useState<SeanceLocal[]>([])
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine)
  const [syncing, setSyncing] = useState<boolean>(false)
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  )
  const seededRef = useRef(false)

  // Formulaire Tata
  const [nom, setNom] = useState('')
  const [prenom, setPrenom] = useState('')
  const [telephone, setTelephone] = useState('')

  // Formulaire Séance
  const [dateSeance, setDateSeance] = useState(
    new Date().toISOString().slice(0, 10)
  )
  const [titreSeance, setTitreSeance] = useState('')
  const [themeCours, setThemeCours] = useState('')
  const [versetCle, setVersetCle] = useState('')
  const [garcons, setGarcons] = useState<number>(0)
  const [filles, setFilles] = useState<number>(0)
  const [dime, setDime] = useState<number>(0)
  const [offrande, setOffrande] = useState<number>(0)
  const [selectedTataIds, setSelectedTataIds] = useState<number[]>([])

  const pendingCount = useMemo(() => {
    const tPending = tatas.filter((t) => (t.sync_status ?? 'pending') === 'pending').length
    const sPending = seances.filter((s) => s.sync_status === 'pending').length
    return tPending + sPending
  }, [tatas, seances])

  const totalEffectif = Math.max(0, Number(garcons) || 0) + Math.max(0, Number(filles) || 0)
  const totalFinances = Math.max(0, Number(dime) || 0) + Math.max(0, Number(offrande) || 0)

  function notify(type: 'ok' | 'err', text: string) {
    setToast({ type, text })
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr))
    }, 4000)
  }

  async function refreshLocalData() {
    const [allTatas, allSeances] = await Promise.all([
      db.tatas.toArray(),
      db.seances.orderBy('date_seance').reverse().toArray(),
    ])
    setTatas(allTatas)
    setSeances(allSeances)
  }

  useEffect(() => {
    let active = true

    ;(async () => {
      if (!seededRef.current) {
        seededRef.current = true
        await seedTatasIfEmpty()
      }
      if (active) await refreshLocalData()
    })()

    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      active = false
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  async function handleAddTata(e: FormEvent) {
    e.preventDefault()
    if (!nom.trim() || !prenom.trim()) return

    await db.tatas.add({
      uuid: crypto.randomUUID(),
      nom: nom.trim(),
      prenom: prenom.trim(),
      telephone: telephone.trim(),
      sync_status: 'pending',
    })

    setNom('')
    setPrenom('')
    setTelephone('')
    notify('ok', 'Tata enregistrée en local.')
    await refreshLocalData()
  }

  function toggleTataSelection(id?: number) {
    if (id === undefined) return
    setSelectedTataIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  async function handleAddSeance(e: FormEvent) {
    e.preventDefault()
    if (!titreSeance.trim() || !themeCours.trim()) return

    const g = Math.max(0, Number(garcons) || 0)
    const f = Math.max(0, Number(filles) || 0)

    const seance: SeanceLocal = {
      uuid: crypto.randomUUID(),
      date_seance: dateSeance,
      titre_seance: titreSeance.trim(),
      theme_cours: themeCours.trim(),
      verset_cle: versetCle.trim() || undefined,
      effectif_garcons: g,
      effectif_filles: f,
      effectif_total: g + f,
      montant_dime: Math.max(0, Number(dime) || 0),
      montant_offrande: Math.max(0, Number(offrande) || 0),
      tata_ids: selectedTataIds,
      sync_status: 'pending',
      updated_at: new Date().toISOString(),
    }

    await db.seances.put(seance)
    setTitreSeance('')
    setThemeCours('')
    setVersetCle('')
    setGarcons(0)
    setFilles(0)
    setDime(0)
    setOffrande(0)
    setSelectedTataIds([])
    notify('ok', 'Séance enregistrée en local.')
    await refreshLocalData()
  }

  async function handleSync() {
    if (!isOnline) {
      notify('err', 'Connexion indisponible : les données restent en attente.')
      return
    }
    setSyncing(true)
    try {
      await syncTatasWithLaravel()
      const res = await syncSeancesToLaravel()
      if (res.error) {
        notify('err', res.error)
      } else {
        notify('ok', `Synchronisation réussie (${res.synced} séance(s)).`)
      }
      await refreshLocalData()
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="vip-app">
      <header className="vip-header">
        <div>
          <span className="vip-eyebrow">École du dimanche · Offline-First</span>
          <h1>Salle VIP</h1>
        </div>

        <div className="vip-header-actions">
          <span className={`pill ${isOnline ? 'pill-ok' : 'pill-warn'}`}>
            <span className="dot" />
            {isOnline ? 'En ligne' : 'Hors ligne'}
          </span>

          <span className="pill pill-muted">
            {pendingCount} en attente
          </span>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSync}
            disabled={syncing || !isOnline}
          >
            {syncing ? 'Synchronisation…' : 'Synchroniser'}
          </button>
        </div>
      </header>

      {toast && (
        <div className={`toast toast-${toast.type}`} role="status">
          {toast.text}
        </div>
      )}

      <main className="vip-grid">
        {/* Colonne gauche : Tatas */}
        <section className="card">
          <div className="card-head">
            <h2>Équipe des tatas</h2>
            <span className="badge">{tatas.length}</span>
          </div>

          <form onSubmit={handleAddTata} className="stack">
            <div className="row-2">
              <label className="field">
                <span>Nom</span>
                <input
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                  placeholder="Nom de la tata"
                  required
                />
              </label>
              <label className="field">
                <span>Prénom</span>
                <input
                  value={prenom}
                  onChange={(e) => setPrenom(e.target.value)}
                  placeholder="Prénom de la tata"
                  required
                />
              </label>
            </div>

            <label className="field">
              <span>Téléphone (optionnel)</span>
              <input
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="+228 90 00 00 00"
              />
            </label>

            <button type="submit" className="btn btn-secondary">
              Ajouter la tata
            </button>
          </form>

          <div className="divider" />

          <p className="hint">Cochez les tatas présentes pour la séance :</p>
          <ul className="tata-list">
            {tatas.map((t) => {
              const checked = t.id !== undefined && selectedTataIds.includes(t.id)
              const synced = t.sync_status === 'synced'
              return (
                <li key={t.uuid} className="tata-item">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTataSelection(t.id)}
                    />
                    <span>
                      <strong>{t.nom}</strong> {t.prenom}
                    </span>
                  </label>
                  <span className={`tag ${synced ? 'tag-ok' : 'tag-pending'}`}>
                    {synced ? 'Synchro' : 'En attente'}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>

        {/* Colonne droite : Nouvelle séance */}
        <section className="card">
          <div className="card-head">
            <h2>Nouvelle séance</h2>
            <span className="pill pill-muted">
              {selectedTataIds.length} tata(s) sélectionnée(s)
            </span>
          </div>

          <form onSubmit={handleAddSeance} className="stack">
            <div className="row-2">
              <label className="field">
                <span>Date</span>
                <input
                  type="date"
                  value={dateSeance}
                  onChange={(e) => setDateSeance(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Verset clé</span>
                <input
                  value={versetCle}
                  onChange={(e) => setVersetCle(e.target.value)}
                  placeholder="Ex. Jean 3:16"
                />
              </label>
            </div>

            <label className="field">
              <span>Titre de la séance</span>
              <input
                value={titreSeance}
                onChange={(e) => setTitreSeance(e.target.value)}
                placeholder="Ex. La foi qui déplace les montagnes"
                required
              />
            </label>

            <label className="field">
              <span>Thème du cours</span>
              <input
                value={themeCours}
                onChange={(e) => setThemeCours(e.target.value)}
                placeholder="Ex. Confiance en Dieu"
                required
              />
            </label>

            <fieldset className="subbox">
              <legend>Effectifs</legend>
              <div className="row-3">
                <label className="field">
                  <span>Garçons</span>
                  <input
                    type="number"
                    min={0}
                    value={garcons}
                    onChange={(e) => setGarcons(Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span>Filles</span>
                  <input
                    type="number"
                    min={0}
                    value={filles}
                    onChange={(e) => setFilles(Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span>Effectif total</span>
                  <input
                    type="text"
                    className="total-field"
                    value={totalEffectif}
                    readOnly
                  />
                </label>
              </div>
            </fieldset>

            <fieldset className="subbox subbox-finance">
              <legend>Dîmes & Offrandes</legend>
              <div className="row-3">
                <label className="field">
                  <span>Dîme (FCFA)</span>
                  <input
                    type="number"
                    min={0}
                    step="50"
                    value={dime}
                    onChange={(e) => setDime(Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span>Offrande (FCFA)</span>
                  <input
                    type="number"
                    min={0}
                    step="50"
                    value={offrande}
                    onChange={(e) => setOffrande(Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span>Somme totale</span>
                  <input
                    type="text"
                    className="total-field total-field-finance"
                    value={formatMoney(totalFinances)}
                    readOnly
                  />
                </label>
              </div>
            </fieldset>

            <button type="submit" className="btn btn-primary">
              Enregistrer la séance
            </button>
          </form>
        </section>
      </main>

      <section className="card mt-lg">
        <div className="card-head">
          <h2>Historique local des séances</h2>
          <span className="badge">{seances.length}</span>
        </div>

        {seances.length === 0 ? (
          <p className="empty">Aucune séance enregistrée pour le moment.</p>
        ) : (
          <div className="table-wrap">
            <table className="vip-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Séance</th>
                  <th>Effectif</th>
                  <th>Dîme</th>
                  <th>Offrande</th>
                  <th>Total</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {seances.map((s) => (
                  <tr key={s.uuid}>
                    <td>{s.date_seance}</td>
                    <td>
                      <strong>{s.titre_seance}</strong>
                      <div className="subtext">{s.theme_cours}</div>
                    </td>
                    <td>
                      {s.effectif_total}{' '}
                      <span className="subtext">
                        ({s.effectif_garcons}G / {s.effectif_filles}F)
                      </span>
                    </td>
                    <td>{formatMoney(s.montant_dime)}</td>
                    <td>{formatMoney(s.montant_offrande)}</td>
                    <td>
                      <strong>{formatMoney(s.montant_dime + s.montant_offrande)}</strong>
                    </td>
                    <td>
                      <span
                        className={`tag ${
                          s.sync_status === 'synced' ? 'tag-ok' : 'tag-pending'
                        }`}
                      >
                        {s.sync_status === 'synced' ? 'Synchronisé' : 'En attente'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default App