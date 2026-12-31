package dev.pocketweb.app

/** The offline, JavaScript-free empty state. Never claims public reachability. */
internal object PocketWelcome {
 fun html(dark:Boolean, sites:Int=0):String {
  val paper=if(dark)"#101C17" else "#F7F2E8"
  val ink=if(dark)"#F7F2E8" else "#163D2E"
  val card=if(dark)"#1A2B22" else "#FFFDF8"
  val muted=if(dark)"#B4C3B8" else "#687A70"
  val chip=if(dark)"#254634" else "#E5EFE4"
  val border=if(dark)"#30483A" else "#E6E1D6"
  val scheme=if(dark)"dark" else "light"
  val count=if(sites==0)"nothing live yet" else "$sites saved on this phone"
  return """
<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>PocketWeb</title><style>
:root{color-scheme:$scheme;--paper:$paper;--ink:$ink;--card:$card;--muted:$muted;--chip:$chip;--border:$border;--peach:#E2875A}
*{box-sizing:border-box}html,body{margin:0;max-width:100%;overflow-x:hidden}
body{background:var(--paper);color:var(--ink);font:15px/1.5 Inter,system-ui,sans-serif;padding:22px 18px 30px}
h1{font-family:Fraunces,Georgia,serif;letter-spacing:-.045em}
a{color:inherit;text-decoration:none}
.hero{background:var(--card);border:1px solid var(--border);border-radius:28px;padding:23px 22px 0;overflow:hidden;box-shadow:0 5px 12px rgba(12,36,24,.06)}
.chip{display:inline-flex;gap:9px;align-items:center;border-radius:99px;background:var(--chip);padding:8px 12px;font-size:12px;font-weight:700}
.dot{display:inline-block;width:10px;height:10px;background:#35A479;border-radius:50%;box-shadow:0 0 0 4px rgba(47,156,112,.17)}
h1{font-size:clamp(39px,9vw,60px);line-height:1.02;margin:24px 0 18px;font-weight:700}
h1 em{font-weight:600;color:var(--peach)}
.hero p{font-size:16px;line-height:1.53;color:var(--muted);margin:0}
.diagram{display:block;width:100%;height:auto;max-height:177px;margin:25px auto -10px;overflow:visible}
.topline{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:25px 3px 12px}
.topline strong{font-size:12px;letter-spacing:.12em}
.topline a{font-size:12px;color:var(--muted)}
.ideas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.idea{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--border);padding:14px 11px;border-radius:19px;min-height:82px;box-shadow:0 2px 4px rgba(18,47,33,.04)}
.symbol{flex:none;display:grid;place-items:center;border-radius:13px;width:37px;height:37px;font-size:22px;background:var(--chip)}
.idea:nth-child(2) .symbol{background:#F3DDD0;color:#B96540}
.name{font-weight:750;font-size:14px}.description{font-size:12px;color:var(--muted);line-height:1.25;margin-top:3px}
.sites{display:flex;justify-content:space-between;align-items:center;border:1px dashed var(--border);border-radius:18px;padding:17px 14px;margin-top:18px;font-size:13px}
.sites span{color:var(--muted);font-size:11px}.counter{background:var(--chip);padding:4px 10px;border-radius:99px;font-weight:700}
.bottom{color:var(--muted);font-size:12px;text-align:center;margin:19px 0 0}
@media(max-width:340px){.ideas{grid-template-columns:1fr}.hero{padding:18px 15px 0}h1{font-size:36px}body{padding:14px 12px}}
</style></head><body>
<section class="hero"><div class="chip"><span class="dot"></span> Ready to create · stored on this phone</div>
<h1>Everything starts with a <em>blank page.</em></h1>
<p>Describe a site and we'll build it. Your pages stay on your phone until you decide to share them.</p>
<svg class="diagram" viewBox="0 0 360 170" aria-label="A phone connected to the web" role="img">
<g fill="none" stroke="#90AF9C" stroke-width="1.5" stroke-dasharray="3 7"><path d="M180 106L45 78M180 106L62 140M180 105L315 70M180 106L305 139"/></g>
<g fill="#E9E8D9"><circle cx="45" cy="78" r="18"/><circle cx="62" cy="140" r="13"/><circle cx="305" cy="139" r="13"/></g>
<circle cx="45" cy="78" r="5" fill="#90A69D"/><circle cx="62" cy="140" r="5" fill="#36A780"/><circle cx="305" cy="139" r="5" fill="#90A69D"/>
<circle cx="315" cy="70" r="19" fill="#F2D9CA"/><text x="306" y="77" font-size="22" fill="#E2875A">◎</text>
<path d="M130 65Q180 15 230 65M144 78Q180 41 216 78M161 89Q180 68 199 89" fill="none" stroke="#50AF89" stroke-linecap="round" stroke-width="3"/>
<rect x="152" y="100" width="56" height="103" rx="12" fill="#163D2E"/><rect x="158" y="108" width="44" height="88" rx="7" fill="#F8F4EC"/>
<rect x="170" y="104" width="20" height="3" rx="2" fill="#94B3A4"/><rect x="164" y="118" width="32" height="21" rx="5" fill="#E9BCA7"/>
<path d="M165 149h28M165 156h22M165 163h27" stroke="#B3BEB3" stroke-width="3" stroke-linecap="round"/></svg></section>
<div class="topline"><strong>START WITH AN IDEA</strong><a href="/__surprise">Surprise me</a></div>
<div class="ideas">
<a class="idea" href="/__idea?kind=portfolio"><span class="symbol">▧</span><div><div class="name">Portfolio</div><div class="description">Show your work</div></div></a>
<a class="idea" href="/__idea?kind=bakery"><span class="symbol">♧</span><div><div class="name">Bakery menu</div><div class="description">Prices &amp; hours</div></div></a>
<a class="idea" href="/__idea?kind=event"><span class="symbol">▦</span><div><div class="name">Event page</div><div class="description">RSVP &amp; details</div></div></a>
<a class="idea" href="/__idea?kind=blog"><span class="symbol">✎</span><div><div class="name">Personal blog</div><div class="description">Write &amp; share</div></div></a>
</div>
<div class="sites"><div>▤ &nbsp;<strong>My sites</strong> <span>— $count</span></div><span class="counter">$sites</span></div>
<div class="bottom">Your website. Your phone. Your open web.</div></body></html>
""".trimIndent()
 }
}
