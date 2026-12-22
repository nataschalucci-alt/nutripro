import { supabase, configured } from './supabase.js'
import * as cloud from './cloud.js'

const $ = (id) => document.getElementById(id)
const el = { load: $('auth-loading'), screen: $('auth-screen'), app: $('app-root'), form: $('auth-form'),
  email: $('auth-email'), pass: $('auth-pass'), pass2: $('auth-pass2'), pass2w: $('auth-pass2-wrap'),
  submit: $('auth-submit'), msg: $('auth-msg'), forgot: $('auth-forgot') }

let mode = 'login' // login | signup | recover
let currentUid = null

const T = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail pelo link que enviamos antes de entrar.',
  'User already registered': 'Este e-mail já está cadastrado. Use "Entrar".',
  'Password should be at least 6 characters': 'A senha precisa ter pelo menos 6 caracteres.',
  'Unable to validate email address: invalid format': 'E-mail inválido.',
}
const tr = (m = '') => T[m] || (/rate limit|too many/i.test(m) ? 'Muitas tentativas. Aguarde um instante e tente novamente.' : /weak|least/i.test(m) ? 'Senha fraca: use ao menos 6 caracteres.' : 'Não foi possível concluir: ' + m)

function msg(text, kind = 'err') { el.msg.textContent = text || ''; el.msg.className = 'auth-msg ' + kind; el.msg.hidden = !text }
function setMode(m) {
  mode = m
  document.querySelectorAll('.auth-tab').forEach((b) => b.classList.toggle('on', b.dataset.mode === m))
  el.pass2w.hidden = m === 'login'
  el.pass.autocomplete = m === 'login' ? 'current-password' : 'new-password'
  el.submit.textContent = m === 'login' ? 'Entrar' : m === 'signup' ? 'Criar conta' : 'Salvar nova senha'
  el.forgot.hidden = m !== 'login'
  el.email.closest('form').querySelector('label[for=auth-email]').hidden = el.email.hidden = m === 'recover'
  document.querySelector('.auth-tabs').hidden = m === 'recover'
  msg('')
}
function show(which) { el.load.hidden = which !== 'load'; el.screen.hidden = which !== 'login'; el.app.hidden = which !== 'app' }

async function enter(user) {
  if (currentUid === user.id) return
  currentUid = user.id
  show('load')
  const patients = await cloud.load(user)
  $('user-email').textContent = user.email || ''
  $('user-email').title = user.email || ''
  show('app')
  window.NutriApp.start({ id: user.id, email: user.email }, patients)
}
function leave() {
  currentUid = null
  cloud.reset()
  window.NutriApp.stop()
  el.pass.value = el.pass2.value = ''
  setMode('login')
  show('login')
}

cloud.status.onError = (t) => window.toast && window.toast(t, '⚠️')
window.NutriCloud = cloud // usado por persistPatients() no app

async function init() {
  if (!configured) {
    el.load.innerHTML = '<div style="max-width:420px;text-align:center;padding:24px">⚠️ Configuração ausente.<br>Defina <b>VITE_SUPABASE_URL</b> e <b>VITE_SUPABASE_PUBLISHABLE_KEY</b> (Vercel → Settings → Environment Variables) e faça um novo deploy.</div>'
    return
  }
  document.querySelectorAll('.auth-tab').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)))

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault()
    msg('')
    const email = el.email.value.trim(), pw = el.pass.value
    if (mode !== 'recover' && !/^\S+@\S+\.\S+$/.test(email)) return msg('Informe um e-mail válido.')
    if (pw.length < 6) return msg('A senha precisa ter pelo menos 6 caracteres.')
    if (mode !== 'login' && pw !== el.pass2.value) return msg('As senhas não conferem.')
    el.submit.disabled = true
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
        if (error) return msg(tr(error.message))
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin } })
        if (error) return msg(tr(error.message))
        if (data.user && data.user.identities && data.user.identities.length === 0) return msg(tr('User already registered'))
        if (!data.session) { setMode('login'); return msg('Conta criada! Enviamos um link de confirmação para ' + email + '. Depois de confirmar, é só entrar.', 'ok') }
      } else {
        const { error } = await supabase.auth.updateUser({ password: pw })
        if (error) return msg(tr(error.message))
        history.replaceState(null, '', location.pathname)
        const { data } = await supabase.auth.getSession()
        setMode('login'); if (data.session) await enter(data.session.user)
      }
    } catch (err) { msg('Falha de conexão. Tente novamente.') } finally { el.submit.disabled = false }
  })

  el.forgot.addEventListener('click', async () => {
    const email = el.email.value.trim()
    if (!/^\S+@\S+\.\S+$/.test(email)) return msg('Digite seu e-mail acima para receber o link de redefinição.')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin })
    error ? msg(tr(error.message)) : msg('Se o e-mail estiver cadastrado, enviamos um link para redefinir a senha.', 'ok')
  })

  $('btn-logout').addEventListener('click', async () => {
    await cloud.flush()
    await supabase.auth.signOut()
    leave() // também ocorre via SIGNED_OUT; é idempotente
  })

  // Eventos de sessão (mesma aba, outras abas, expiração/refresh)
  supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(async () => { // fora do callback para evitar deadlock do cliente
      if (event === 'PASSWORD_RECOVERY') { show('login'); setMode('recover'); return }
      if (event === 'SIGNED_OUT' || (!session && currentUid)) return leave()
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && mode !== 'recover') await enter(session.user)
    }, 0)
  })

  const { data } = await supabase.auth.getSession()
  if (data.session) { if (mode !== 'recover') await enter(data.session.user) } else if (mode !== 'recover') show('login')
}

init()
