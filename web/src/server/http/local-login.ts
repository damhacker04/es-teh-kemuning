import { adminPages } from './assets'

// Tujuan harus termasuk dalam daftar halaman admin. Jangan bawa kueri pengguna.
export function destination(url: URL) {
  const path = url.searchParams.get('next')
  return path && adminPages.has(path) ? path : '/'
}

export function localLoginPage(url: URL) {
  const target = encodeURIComponent(destination(url))
  return new Response(
    `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Masuk ke dasbor · Dapoer Ibu17</title>
  <link rel="stylesheet" href="/login.css">
  <link rel="icon" href="/brand/logo.jpg">
</head>
<body>
  <main>
    <header><img src="/brand/logo.jpg" alt="" width="54" height="54">Dapoer Ibu17</header>
    <p class="label">Pengelolaan toko</p>
    <h1>Masuk ke dasbor</h1>
    <p>Coba kelola toko sebagai Om Agus dengan data di komputer ini.</p>
    <form action="/api/auth/login?next=${target}" method="post">
      <button type="submit">Masuk sebagai pemilik lokal</button>
    </form>
    <footer>Simulasi lokal · Gunakan data fiktif</footer>
  </main>
</body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}

export const loginStyle = `
@font-face {font-family:Inter; src:url('/fonts/inter.woff2') format('woff2'); font-display:swap}
@font-face {font-family:Fraunces; src:url('/fonts/fraunces.woff2') format('woff2'); font-display:swap}
body {margin:0; display:grid; place-items:center; min-height:100vh; min-height:100svh; color:#572d35; font:1rem/1.55 Inter,Arial,sans-serif; background:#fbf7f2}
main {margin:1rem; width:min(100% - 2rem, 29rem); padding:clamp(1.4rem,6vw,2.7rem); box-sizing:border-box; border:1px solid #e9dce0; border-radius:1.6rem; background:#fffdfb; box-shadow:0 20px 60px #782d380d}
header,h1 {font:700 1.4rem Fraunces,Georgia,serif; margin:0}
header {display:flex; gap:.75rem; align-items:center; color:#782d38}
img {border-radius:50%}
.label {margin:2.5rem 0 .6rem; font-size:.73rem; color:#782d38; letter-spacing:.12em; text-transform:uppercase; font-weight:750}
h1 {font-size:clamp(2rem,7vw,2.45rem); line-height:1.08}
p,footer {color:#715e65}
button {width:100%; background:#782d38; color:white; border:0; border-radius:999px; padding:1rem; margin:1rem 0; font:inherit; font-weight:650; cursor:pointer}
button:hover {background:#60252f}
button:focus-visible {outline:3px solid #782d38; outline-offset:4px}
footer {font-size:.82rem; text-align:center}
`
