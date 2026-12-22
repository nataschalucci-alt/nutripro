import { supabase } from './supabase.js'

const P = 'nutripro_patients'
const C = 'nutripro_consultas'
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'c_' + Date.now() + Math.random().toString(16).slice(2))
const cacheKey = (uid) => 'nutripro_v5_' + uid
const LEGACY = 'nutripro_v5'

let uid = null
let known = { p: new Set(), c: new Set() }
let timer = null
let chain = Promise.resolve()
let latest = null
export const status = { onError: () => {}, onOk: () => {} }

function readCache(userId) {
  try { const s = JSON.parse(localStorage.getItem(cacheKey(userId)) || 'null'); return s && Array.isArray(s.PATIENTS) ? s.PATIENTS : null } catch { return null }
}
function writeCache(patients) {
  try { localStorage.setItem(cacheKey(uid), JSON.stringify({ ts: new Date().toISOString(), PATIENTS: patients })) } catch {}
}

function toRows(patients) {
  const pr = [], cr = []
  patients.forEach((p) => {
    const { consultas = [], ...rest } = p
    pr.push({ user_id: uid, id: p.id, nome: p.nome || '', data: rest })
    consultas.forEach((c) => {
      if (!c.id) c.id = uuid()
      cr.push({ user_id: uid, id: c.id, patient_id: p.id, data: c })
    })
  })
  return { pr, cr }
}

async function push(patients) {
  const { pr, cr } = toRows(patients)
  if (pr.length) { const { error } = await supabase.from(P).upsert(pr, { onConflict: 'user_id,id' }); if (error) throw error }
  if (cr.length) { const { error } = await supabase.from(C).upsert(cr, { onConflict: 'user_id,id' }); if (error) throw error }
  const nowP = new Set(pr.map((r) => r.id)), nowC = new Set(cr.map((r) => r.id))
  const delC = [...known.c].filter((id) => !nowC.has(id))
  const delP = [...known.p].filter((id) => !nowP.has(id))
  if (delC.length) { const { error } = await supabase.from(C).delete().in('id', delC); if (error) throw error }
  if (delP.length) { const { error } = await supabase.from(P).delete().in('id', delP); if (error) throw error }
  known = { p: nowP, c: nowC }
}

export async function load(user) {
  uid = user.id
  const [pp, cc] = await Promise.all([
    supabase.from(P).select('id,data,created_at').order('created_at', { ascending: true }),
    supabase.from(C).select('id,patient_id,data'),
  ])
  if (pp.error || cc.error) {
    const cached = readCache(uid)
    status.onError('Sem conexão com o servidor — usando cópia local.')
    return cached || []
  }
  const byP = {}
  cc.data.forEach((r) => { (byP[r.patient_id] = byP[r.patient_id] || []).push({ ...r.data, id: r.id }) })
  const patients = pp.data.map((r) => ({
    ...r.data,
    id: r.id,
    consultas: (byP[r.id] || []).sort((a, b) => String(a.data).localeCompare(String(b.data))),
  }))
  known = { p: new Set(pp.data.map((r) => r.id)), c: new Set(cc.data.map((r) => r.id)) }

  // Migração única: dados antigos guardados só neste navegador (antes do login)
  if (!patients.length) {
    try {
      const old = JSON.parse(localStorage.getItem(LEGACY) || 'null')
      if (old && Array.isArray(old.PATIENTS) && old.PATIENTS.length &&
          window.confirm('Encontramos ' + old.PATIENTS.length + ' paciente(s) salvos neste navegador antes do login. Importar para a sua conta?')) {
        await push(old.PATIENTS)
        localStorage.removeItem(LEGACY)
        writeCache(old.PATIENTS)
        return old.PATIENTS
      }
    } catch (e) { status.onError('Não foi possível importar os dados antigos.') }
  }
  writeCache(patients)
  return patients
}

export function save(patients) {
  if (!uid) return
  latest = JSON.parse(JSON.stringify(patients))
  toRows(patients) // garante ids estáveis nas consultas locais
  writeCache(patients)
  clearTimeout(timer)
  timer = setTimeout(() => {
    chain = chain.then(async () => {
      const snap = latest
      try { await push(snap); status.onOk() } catch (e) { console.error(e); status.onError('Não foi possível sincronizar. Seus dados estão salvos neste navegador.') }
    })
  }, 300)
}

export async function flush() { clearTimeout(timer); if (latest && uid) { try { await push(latest) } catch {} } }
export function reset() { uid = null; known = { p: new Set(), c: new Set() }; latest = null; clearTimeout(timer) }
