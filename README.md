# NutriPro — com login (Supabase Auth)

## 1) Banco (uma vez)
Supabase → SQL Editor → cole e rode `supabase/migrations/20261222_nutripro_auth_isolamento.sql`.
Cria `nutripro_patients` e `nutripro_consultas` com RLS (`auth.uid() = user_id`): cada nutricionista só acessa as próprias linhas.

## 2) Auth no painel do Supabase
- Authentication → URL Configuration: coloque a URL da Vercel em **Site URL** e em **Redirect URLs** (confirmação de e-mail e redefinição de senha voltam para ela).
- Authentication → Providers → Email: se "Confirm email" estiver ligado, o novo usuário precisa confirmar o e-mail antes de entrar.

## 3) Vercel
Framework: Vite · Build: `npm run build` · Output: `dist`
Variáveis: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (nunca a secret key).

## Dev local
`cp .env.example .env.local` → preencha → `npm install` → `npm run dev`
