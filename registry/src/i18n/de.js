// Die Wörter des Relays auf Deutsch: dieselben Schlüssel wie en.js (src/words.js erklärt das Format). Du-Form, kurze Sätze;
// die Regeln (terms.body) formell-neutral und maßgeblich, das Impressum unpersönlich.
import {PROVIDER} from '../terms.js';
// Die Regeln auf Deutsch: dieselben Aussagen wie terms.js (Englisch), in derselben Reihenfolge. Diese Fassung ist maßgeblich.
// Formell-neutral, ohne Anrede-Wechsel: „Sie“ nur, wo eine Anrede nötig ist. Die Zahlen kommen aus src/index.js.
const termsDe=({day,video,bonusDay,bonusMaxDay,bonusVideo,bonusMaxVideo,edge})=>{const n=x=>x.toLocaleString('de-DE');const P=PROVIDER;return '<h1>Wie PocketWeb funktioniert und welche Regeln gelten</h1>'+
'<p><small>Diese Seite gibt es auch auf Englisch (<a href="?lang=en" hreflang="en">English version</a>). Maßgeblich ist die deutsche Fassung.</small></p>'+
'<div class="card"><h2 id="short">Kurz gesagt</h2><ul>'+
'<li><b>Was es ist:</b> eine App, die auf dem Handy eine Website erstellt und sie von dort ausliefert. Besucherinnen und Besucher öffnen sie unter <b>pocketweb.party</b>, einem kleinen Dienst, der jeden Aufruf an das Handy weiterleitet und die Seite von dort zurückliefert. Diesen Dienst nennen wir <b>das Relay</b>. Ein Konto ist nicht nötig.</li>'+
'<li><b>Was auf dem Handy bleibt:</b> die Seiten, Fotos und Beiträge sowie die Einträge und Anfragen, die andere schicken. Nichts davon wird dauerhaft hochgeladen.</li>'+
'<li><b>Was wir speichern:</b> wie die Website zu erreichen ist, ihren Kurznamen, Besuchszahlen der letzten 30 Tage und den Verzeichniseintrag, falls er eingeschaltet ist. Nachrichten warten hier nur, solange das Handy aus ist.</li>'+
'<li><b>Wenn das Handy aus ist:</b> Gäste sehen einen kurzen Hinweis und die hinterlassene Notiz, falls es eine gibt. Hat die Website ein Anfrageformular, kann es trotzdem abgeschickt werden; die Anfrage wartet auf das Handy. Gäste können auch auf <b>Anklopfen</b> tippen: Das schickt dem Handy eine Benachrichtigung, dass jemand da war, ohne Nachricht und ohne Angaben über die Person.</li>'+
'<li><b>Was es kostet:</b> derzeit nichts. PocketWeb ist kostenlos, solange es neu ist. Sollte sich das ändern, wird es vorher in der App angekündigt, und keine Website, die schon online ist, wird deswegen ohne Vorwarnung abgeschaltet.</li>'+
'<li><b>Wer es betreibt:</b> '+P.company+', eine kleine Firma in Bretten, Deutschland. <a href="#who">Anschrift und Kontakt</a>.</li>'+
'<li><b>So hört man auf:</b> die Website in der App offline nehmen, den Verzeichniseintrag ausschalten, die Warteliste verlassen. Alles davon wirkt sofort.</li>'+
'</ul></div>'+
'<p>Die Einzelheiten folgen. Sie beschreiben den Dienst so, wie er heute gebaut ist.</p>'+
'<p class="links"><a href="#rules">Die Regeln</a><a href="#names">Kurznamen</a><a href="#phone">Was auf dem Handy bleibt</a><a href="#relay">Was das Relay speichert</a><a href="#away">Wenn das Handy aus ist</a><a href="#limits">Tägliche Grenzen</a><a href="#leave">So hört man auf</a><a href="#who">Wer PocketWeb betreibt</a></p>'+

'<h2 id="rules">Die Regeln</h2>'+
'<p>Websites auf PocketWeb dürfen nicht genutzt werden für Betrug oder Phishing, um sich als eine andere Person oder Firma auszugeben, für rechtswidrige Inhalte, für Belästigung, für Hass, für sexuelle Inhalte, für verherrlichte Gewalt oder für Schadsoftware.</p>'+
'<p>Jede und jeder kann eine Website über den Link „Missbrauch melden“ unten auf ihren Seiten melden. Die Menschen, die PocketWeb betreiben, lesen die Meldungen. Eine Website, die gegen diese Regeln verstößt, kann entfernt werden: Das Relay gibt dann keine Besuche mehr an sie weiter, ihr Kurzname wird zurückgehalten und ihr Verzeichniseintrag gelöscht.</p>'+

'<h2 id="names">Kurznamen</h2>'+
'<p>Ein Kurzname wie <b>anna.pocketweb.party</b> wird nach dem Prinzip „Wer zuerst kommt, mahlt zuerst“ vergeben, einer pro Website. Er besteht aus 3 bis 32 Kleinbuchstaben, Ziffern oder Bindestrichen. Namen bekannter Marken, von Banken, Zahlungs- und Behördendiensten und Wörter wie „login“ oder „support“ werden nicht vergeben.</p>'+
'<p><b>Ein Kurzname bleibt bestehen.</b> Er läuft nicht ab und wird nicht entzogen, weil das Handy aus ist oder länger nichts gepostet wurde. Frei wird er nur, wenn in der App ein anderer Name gewählt wird.</p>'+
'<p>Die Menschen, die PocketWeb betreiben, können einen Namen in zwei Fällen von Hand zurücknehmen: Die Website wurde wegen eines Verstoßes gegen die Regeln oben entfernt, oder der Name ist der Name oder die Marke einer anderen Person oder Firma. Der lange Link (pocketweb.party/s/ und die Nummer der Website) funktioniert weiter, wenn ein Name wechselt, außer die Website wurde entfernt.</p>'+

'<h2 id="phone">Was auf dem Handy bleibt</h2>'+
'<ul><li>Die Seiten, Texte, Fotos, Videos und Beiträge sowie die Entwürfe. Änderungen sehen Gäste erst, wenn auf „Veröffentlichen“ getippt wird; ein Beitrag, ein freigegebener Gästebucheintrag und eine Website von Freunden, die auf die eigene gesetzt wird, gehen von selbst online, und zwar nur diese eine Änderung.</li><li>Gästebucheinträge und Rückrufwünsche, sobald sie das Handy erreicht haben, und wer angeklopft hat.</li><li>Die Websites, denen man folgt.</li><li>Der Schlüssel, mit dem sich nachweisen lässt, wem die Website gehört. Die App zeigt seine 24 Wiederherstellungswörter und speichert eine Sicherungsdatei: das Menü öffnen (die drei Punkte oben) und auf „Wenn du dein Handy verlierst“ tippen. Ohne sie bedeutet ein verlorenes Handy eine verlorene Website.</li></ul>'+
'<p>Nichts davon wird dauerhaft hochgeladen. Eine Seite läuft durch das Relay, wenn jemand sie besucht; Kopien werden höchstens '+edge+' auf Servern von Cloudflare in der Nähe der Besucherin oder des Besuchers aufbewahrt (Cloudflare ist die Firma, auf deren Rechnern das Relay läuft; viele Websites nutzen sie), damit eine viel besuchte Seite nicht für jeden Aufruf das Handy fragt.</p>'+

'<h2 id="relay">Was das Relay speichert, genau</h2>'+
'<div class="card"><h3>Zu jeder Website</h3><ul>'+
'<li>Ihren öffentlichen Schlüssel und eine signierte Notiz, wie sie zu erreichen ist: ihre Adresse, eine Versionsnummer und von wann bis wann die Notiz gilt. Eine Notiz gilt höchstens sechs Stunden und wird einen Tag nach ihrem Ablauf gelöscht.</li>'+
'<li>Wann die Website zum ersten Mal gesehen wurde. Bleibt gespeichert.</li>'+
'<li>Ihren Kurznamen, falls sie einen hat, und wann er gesichert wurde.</li>'+
'<li>Bei einem Umzug zu einem anderen Anbieter: die signierte Notiz mit der neuen Adresse, damit alte Links und Follower dorthin finden. Sie bleibt, bis die Website zurückkommt.</li>'+
'<li>Ihren Verzeichniseintrag, nur wenn er eingeschaltet ist: Kategorie, Land, bis zu drei Orte, eine Zeile, der Titel der Website, wann er sich geändert hat und wann die Website zuletzt online war. Gelöscht, wenn er ausgeschaltet wird, wenn die Website 90 Tage nicht online war oder wenn die Website entfernt wird.</li>'+
'<li>Ob die Website offline genommen wurde und seit wann, damit das Verzeichnis den Eintrag weglässt, bis die Website zurück ist. Gelöscht, wenn sie zurück ist.</li>'+
'<li>Welche Website einem PocketWeb gezeigt hat, falls man das angegeben hat. Wer PocketWeb über die Website einer befreundeten Person gefunden hat, kann diese Website in der App nennen („Hast du PocketWeb über die Website von Freunden entdeckt?“); diese Website wird dann so vermerkt, dass sie die neue gebracht hat, und bekommt dafür Platz für mehr Besuche und einen kleineren PocketWeb-Hinweis. Bleibt gespeichert.</li>'+
'<li>Für die Verbindung zum Handy: wann es zuletzt online war, den Code, mit dem das Relay dem Handy eine Benachrichtigung schicken kann, wenn jemand anklopft, die Abwesenheitsnotiz und Öffnungszeiten, falls eingetragen, und die Versionsnummer der Website, damit Gäste die neueste Seite bekommen. Außerdem, was die Seiten für Abwesenheit, Offline und Dank von der Website zeigen: ihren Titel und das Zeichen davor, ihre Farben, die Art ihrer Schriften (etwa Serifenschrift oder Handschrift), bis zu drei Knöpfe zum Anrufen, für WhatsApp oder E-Mail, die die Website zeigt, mit ihren Worten, welche Seite ihr Anfrageformular hat, welche Art Anfrage es ist, welchen Namen das Formular bekommen hat und mit welchen Worten es nach einem Datum fragt, und ob es nach einem Tag fragt, wo ihr oberstes Foto liegt (für die Vorschau, wenn der Link geteilt wird) und in welcher Sprache die Website ist.</li>'+
'<li>Besuchszahlen der letzten 30 Tage: Besuche, Gäste, Besuche während der Abwesenheit, Anklopfen, Abrufe des Newsfeeds, Besuche und Lesende pro Seite und wie viele Gäste über den Freunde-Block einer anderen Website gekommen sind und wie viele der eigene an jede befreundete Website geschickt hat. Ein Gast wird mit einer verschlüsselten Form seiner Internetadresse und seines Browsers gezählt, die sich jeden Tag ändert, also einmal am Tag; die Liste eines Tages wird an einem späteren Tag geleert, und wer es war, wird nie gespeichert. Solange das Handy online ist, erfährt es außerdem in dem Moment, welche Seite gerade gelesen wird (nicht von wem), für „gerade jetzt“ und die Hinweise des Tages; das Relay behält davon nichts.</li>'+
'<li>Wie viel von der heutigen Grenze die Website verbraucht hat, wie viele Websites sie gebracht hat und die Links der letzten zehn.</li>'+
'<li>Solange das Handy aus ist, und nur bis es zurück ist: bis zu 20 Anklopfer, neue Folgende, Herzen und Freunde-Hinweise von anderen Websites (ihr Name und Link, bei einem Herz auch welcher Beitrag), bis zu 20 Rückrufwünsche (Name, Telefonnummer oder E-Mail und Nachricht, die die Person eingegeben hat) und bis zu 20 Gästebucheinträge. Sie werden dem Handy übergeben, wenn es sich verbindet, und dann im Relay gelöscht.</li>'+
'</ul></div>'+
'<div class="card"><h3>Zu allen anderen</h3><ul>'+
'<li>Meldungen: die Website, der Grund, die Notiz, wann, und eine verschlüsselte Form der Internetadresse der meldenden Person, um wiederholte Meldungen zu erkennen.</li>'+
'<li>Zähler für die täglichen Grenzen unten, gespeichert unter einer verschlüsselten Form einer Internetadresse oder unter einer Website, und nach einem Tag gelöscht.</li>'+
'<li>Die Warteliste: E-Mail, Handynummer, falls angegeben, Art des Handys, die Website, über die man kam, und wann man sich eingetragen hat. Gelöscht, wenn man die Liste verlässt.</li>'+
'<li>Entfernte Websites: welche, warum und wann.</li>'+
'<li>Zwei kleine Cookies im Browser, die nur das Relay liest: <code>pw_lang</code> merkt sich die Sprache, die auf den eigenen Seiten des Relays gewählt wurde, und <code>pw_own</code> markiert den Browser, mit dem jemand die eigene Website aus der App geöffnet hat, damit die eigenen Besuche nicht mitgezählt werden. Beide halten ein Jahr und lassen sich jederzeit im Browser löschen.</li>'+
'</ul></div>'+
'<p>Das Relay läuft bei Cloudflare. Wie jeder Webhoster verarbeitet Cloudflare die Internetadressen der Besucherinnen und Besucher, um den Verkehr zu transportieren; der eigene Code des Relays schreibt kein Protokoll darüber, wer zu Besuch war.</p>'+
'<p>Eine Website kann einen Player für Musik oder Videos von SoundCloud, Spotify, YouTube, Bandcamp oder Vimeo zeigen. Von diesen Diensten wird nichts geladen, bevor ein Gast auf Abspielen tippt; ab dann sieht der jeweilige Dienst den Besuch.</p>'+

'<h2 id="away">Wenn das Handy aus ist</h2>'+
'<p>Die Website ist offen, solange das Handy online ist und PocketWeb läuft. Mit „Online bleiben, wenn der Bildschirm aus ist“ bleibt sie offen, wenn die App geschlossen wird; ist das ausgeschaltet, ist sie nur offen, solange die App offen ist.</p>'+
'<p>Andernfalls sehen Gäste den Hinweis, dass die Website gerade nicht erreichbar ist, wann das Handy zuletzt online war und die Abwesenheitsnotiz und Öffnungszeiten, falls eingetragen. Wurde die Website selbst offline genommen, steht dort, dass sie vorerst offline ist, zusammen mit der Abwesenheitsnotiz; Anklopfen ist dann nicht möglich. Sonst können Gäste anklopfen: Das Handy bekommt eine Benachrichtigung, höchstens eine alle zehn Minuten, egal wie viele anklopfen. Hat die Website ein Anfrageformular, steht es in beiden Fällen auch auf diesem Hinweis, mit denselben Feldern, und die Anfrage wartet auf das Handy. Anklopfer, Rückrufwünsche und Gästebucheinträge warten auf das Handy wie oben beschrieben; die ältesten fallen weg, sobald es mehr als 20 sind.</p>'+

'<h2 id="limits">Tägliche Grenzen</h2>'+
'<p>Tage werden in UTC gezählt.</p><ul>'+
'<li>Das Handy einer Website beantwortet bis zu '+n(day)+' Anfragen am Tag (eine Seite mit ihren Bildern sind ein paar Anfragen) und '+n(video)+' Videostücke (ein Videoaufruf sind etwa fünfzig). Für jede Website, die sie gebracht hat, kommen '+n(bonusDay)+' und '+n(bonusVideo)+' dazu, höchstens '+n(bonusMaxDay)+' und '+n(bonusMaxVideo)+' mehr. Danach ruht die Website bis Mitternacht. Kopien in der Nähe der Gäste zählen nicht.</li>'+
'<li>Neue Kurznamen: 3 am Tag von einer Internetverbindung.</li>'+
'<li>Gästebucheinträge: 20 am Tag von einer Website.</li>'+
'<li>Anklopfen als Website: einmal am Tag bei derselben Website, 30-mal am Tag insgesamt.</li>'+
'<li>Rückrufwünsche: 30 am Tag an eine Website.</li>'+
'<li>Änderungen im Verzeichnis: 5 am Tag für eine Website.</li>'+
'<li>Angeben, wer einem PocketWeb gezeigt hat: einmal pro Website, innerhalb von 14 Tagen nach ihrem ersten Tag, und für 3 Websites am Tag von einer Internetverbindung.</li>'+
'</ul>'+

'<h2 id="leave">So hört man auf</h2><ul>'+
'<li><b>Die Website offline nehmen:</b> in der App auf „Website offline nehmen“ tippen, unter „Länger weg?“ auf dem ersten Bildschirm (dort lässt sich eine Notiz für Gäste hinterlassen) oder unten auf der Seite zum Veröffentlichen. Wer den Link besucht, sieht dann, dass die Website vorerst offline ist. Erneutes Veröffentlichen bringt sie zurück. Wird stattdessen die App deinstalliert, sehen Gäste die Abwesenheitsseite mit dem Zeitpunkt, an dem das Handy zuletzt online war.</li>'+
'<li><b>Den Kurznamen zurückgeben:</b> Dafür gibt es noch keinen Knopf. Wird ein anderer Name gewählt, ist der alte sofort wieder frei.</li>'+
'<li><b>Das Verzeichnis verlassen:</b> den Eintrag in der App ausschalten. Er wird sofort gelöscht.</li>'+
'<li><b>Die Warteliste verlassen:</b> <a href="https://pocketweb.party/waitlist/leave">auf dieser Seite</a>. E-Mail und Nummer werden sofort gelöscht.</li>'+
'</ul><p>Danach hat das Relay noch, wann die Website zum ersten Mal gesehen wurde, welche Website einem PocketWeb gezeigt hat, Meldungen über sie und die Besuchszahlen der letzten 30 Tage. Einen Knopf zum Löschen gibt es dafür noch nicht: <a href="#who">Schreiben Sie uns</a>, dann löschen wir sie von Hand.</p>'+
'<p>Um eine Website zu melden, den Link „Missbrauch melden“ unten auf ihren Seiten nutzen oder <code>https://pocketweb.party/report?site=</code> öffnen, gefolgt von ihrer 64-stelligen Nummer aus dem langen Link.</p>'+
'<h2 id="who">Wer PocketWeb betreibt</h2>'+
'<h3>Angaben gemäß § 5 DDG</h3>'+
'<p>'+P.company+'<br>'+P.street+'<br>'+P.town+'<br>'+P.country.de+'</p>'+
'<h3>Vertreten durch</h3><p>den Geschäftsführer '+P.director+'</p>'+
'<h3>Registereintrag</h3><p>Registergericht: '+P.court+'<br>Registernummer: '+P.register+'</p>'+
'<h3>Kontakt</h3><p>E-Mail: <a href="mailto:'+P.email+'">'+P.email+'</a></p>'+
'<p>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV: '+P.director+', Anschrift wie oben. Für die Inhalte der einzelnen Websites sind deren Inhaberinnen und Inhaber verantwortlich.</p>'+
'<p>Unter dieser Adresse beantworten wir alle Fragen rund um PocketWeb. Auf Wunsch löschen wir auch, was das Relay über eine Website speichert.</p>';};

const hostTermsDe=({host,operator,contact,day,edge})=>'<h1>Wie dieser Anbieter funktioniert und welche Regeln gelten</h1>'+
'<div class="card"><h2 id="short">Kurz gesagt</h2><ul>'+
'<li><b>Was es ist:</b> '+host+' leitet Besuche an Websites weiter, die mit der App PocketWeb gemacht sind und auf den Handys ihrer Besitzerinnen und Besitzer liegen. Es gibt mehrere solche Anbieter, jeder wird von jemand anderem betrieben.</li>'+
'<li><b>Was auf dem Handy bleibt:</b> Seiten, Fotos, Beiträge und die Nachrichten und Anfragen, die Leute schicken.</li>'+
'<li><b>Was dieser Anbieter speichert:</b> wie eine Website zu erreichen ist, ihren Kurznamen oder ihre eigene Domain, Besuchszahlen für 30 Tage und einen Eintrag im Verzeichnis, wenn er eingeschaltet ist. Nachrichten warten hier nur, solange ein Handy aus ist.</li>'+
'<li><b>So wechselst du:</b> Mit der App zieht eine Website zu einem anderen Anbieter um. Dieser hier leitet Gäste dann an die neue Adresse weiter.</li></ul></div>'+
'<h2 id="rules">Die Regeln</h2>'+
'<p>Websites hier dürfen nicht für Betrug oder Phishing, das Auftreten als andere Person oder Firma, illegale Inhalte, Belästigung, Hass, sexuelle Inhalte, verherrlichte Gewalt oder Schadsoftware genutzt werden. Jeder kann eine Website über „Missbrauch melden“ unten auf ihren Seiten melden. Wer diesen Anbieter betreibt, liest die Meldungen und kann eine Website entfernen.</p>'+
'<h2 id="relay">Was dieser Anbieter genau speichert</h2><ul>'+
'<li>Zu jeder Website: ihren öffentlichen Schlüssel und eine signierte Notiz, wie sie zu erreichen ist (höchstens sechs Stunden gültig), wann sie zuerst gesehen wurde, ihren Kurznamen und ihre eigene Domain, ihren Eintrag im Verzeichnis, ob sie offline genommen wurde, welche Website sie mitgebracht hat, und für die Seiten, die für sie einspringen, wenn das Handy aus ist: Titel, Farben, Schriften und Kontaktknöpfe.</li>'+
'<li>Ist eine Website umgezogen: ihre neue Adresse, von ihr selbst signiert, damit alte Links weiter funktionieren.</li>'+
'<li>Besuchszahlen für 30 Tage. Ein Gast wird mit einer verschlüsselten Form von Internetadresse und Browser gezählt, die sich täglich ändert; wer es war, wird nicht gespeichert.</li>'+
'<li>Solange ein Handy aus ist: je bis zu 20-mal Anklopfen, Anfragen und Gästebucheinträge, gelöscht, sobald das Handy sie hat.</li>'+
'<li>Kopien von Seiten für höchstens '+edge+', damit eine gut besuchte Seite nicht jedes Mal das Handy fragt. Höchstens '+day.toLocaleString('de-DE')+' Anfragen am Tag gehen an ein Handy.</li>'+
'<li>Meldungen mit einer verschlüsselten Form der Internetadresse, von der sie kamen, und entfernte Websites mit dem Grund.</li>'+
'<li>Zwei kleine Cookies: <code>pw_lang</code> für die Sprache, die du hier gewählt hast, und <code>pw_own</code> für den Browser der Besitzerin oder des Besitzers, damit eigene Besuche nicht zählen.</li></ul>'+
'<h2 id="who">Wer diesen Anbieter betreibt</h2><p>'+(operator||'Wer diesen Anbieter betreibt, ist nicht angegeben. Überleg dir gut, ob du ihm deine Website anvertraust.')+(contact?'<br>'+contact:'')+'</p>'+
'<p><small>Die Macher von PocketWeb betreiben '+host+' nicht und können nicht sehen oder ändern, was hier passiert.</small></p>';
export default {
 "ex.all":"Alle Beispiele",
 "ex.cafe":"Ein ruhiges Café mit Karte und Öffnungszeiten.",
 "ex.duck":"Ein Teich, ein Zauberstab und eine Preisliste für Zaubersprüche. Auf Englisch.",
 "ex.floppies":"Ein alter Computer-Desktop. Irgendetwas wohnt darin. Auf Englisch.",
 "ex.hamster":"Goth, zwei Jahre alt, niemand versteht ihn. Auf Englisch.",
 "ex.landH2":"Wild, schlicht oder irgendwo dazwischen.",
 "ex.landLead":"Ausgedachte Websites, gemacht mit dem, was in der App steckt. Klick dich ruhig durch.",
 "ex.lead":"Zehn Websites zum Durchklicken, von ganz vernünftig bis völlig verrückt. Wir haben sie uns ausgedacht, um zu zeigen, was die App kann: Die Leute, Orte und Preise darin sind nicht echt.",
 "ex.link":"Jedes Beispiel hat eine ganz normale Adresse, du kannst es also von deiner eigenen Website aus verlinken. Am Ende jeder Seite führt ein Ring zum nächsten Beispiel. Folgen oder ins Gästebuch schreiben geht hier nicht, denn hinter den Beispielen steckt kein Handy und kein Mensch.",
 "ex.linkTitle":"Zum Verlinken",
 "ex.montag":"Ein Verein, der den Montag abschaffen will. Es blinkt.",
 "ex.moon":"Vaporwave, Herzschmerz und offene Schulden. Auf Englisch.",
 "ex.near":"Schau dir so lange <a href=\"{link}\">ein paar Beispiele</a> an.",
 "ex.next":"Weiter",
 "ex.note":"Beispiel-Website: Hier ist alles ausgedacht.",
 "ex.pigeons":"Die Wahrheit über Vögel, direkt aus dem Jahr 1997. Auf Englisch.",
 "ex.pottery":"Eine ruhige Website für ein Töpferstudio, mit Preisen und Kursen. Auf Englisch.",
 "ex.previous":"Zurück",
 "ex.random":"Zufall",
 "ex.ring":"Der Ring der Beispiele",
 "ex.runners":"Eine freundliche Vereinsseite mit festen Lauftreffs. Auf Englisch.",
 "ex.surprise":"Überrasch mich",
 "ex.title":"Beispiel-Websites",
 "ex.toast":"Eine Homepage von 1996 mit Feuer, Glitzer und einem Gespenst zum Füttern. Auf Englisch.",
 "host.terms":hostTermsDe,
 "host.title":"Ein Zuhause für Websites vom Handy",
 "host.lead":"Auf {host} erreichst du Websites, die mit der App PocketWeb gemacht sind. Die Seiten selbst bleiben auf den Handys der Leute, denen sie gehören.",
 "host.use":"Mit deiner Website hierher umziehen",
 "host.how":"Öffne in PocketWeb das Menü (die drei Punkte oben), tipp auf „Wo meine Website läuft“ und gib diese Adresse ein:",
 "host.run":"Betrieben von {operator}.",
 "host.noone":"Wer diesen Anbieter betreibt, ist nicht angegeben.",
 "ago.days":{"one": "vor {n} Tag", "other": "vor {n} Tagen"},
 "ago.hours":{"one": "vor {n} Stunde", "other": "vor {n} Stunden"},
 "ago.minutes":{"one": "vor {n} Minute", "other": "vor {n} Minuten"},
 "ago.moment":"gerade eben",
 "away.again":"Du kannst noch einmal anklopfen.",
 "away.asSite":"Du hast selbst eine Website mit PocketWeb? <a href=\"{link}\">Klopf in der App mit deiner Website an</a>, dann sieht man, wer es war.",
 "away.knock":"Anklopfen",
 "away.knockWhat":"Beim Anklopfen bekommt das Handy eine Benachrichtigung, ohne Nachricht und ohne Angaben über dich.",
 "away.knocked":"Du hast angeklopft. Sobald jemand aufmacht, erscheint hier die Website.",
 "away.lastHere":"Zuletzt online: {ago}.",
 "away.lives":"Diese Website läuft auf einem Handy und ist nur da, wenn das Handy an ist.",
 "away.lookNow":"Jetzt nachschauen",
 "away.looks":"Diese Seite prüft alle 30 Sekunden, ob die Website wieder da ist.",
 "away.never":"Unter dieser Adresse war noch nie eine Website online.",
 "away.openToday":"Heute geöffnet",
 "away.ownWords":"Notiz von der Website.",
 "away.pagesBack":"Sobald {name} zurück ist, siehst du hier wieder die Website.",
 "away.pause":"Animation anhalten",
 "away.title":"Gerade nicht da",
 "away.titleNamed":"{name} ist gerade nicht da",
 "back.site":"Zurück zur Website",
 "back.to":"Zurück zu {name}",
 "bar.about":"Über diese Website",
 "bar.follow":"Folgen",
 "bar.followSite":"Dieser Website folgen",
 "bar.madeOnPhone":"Auf dem Handy gemacht, mit PocketWeb",
 "bar.madeWith":"Gemacht mit PocketWeb",
 "bar.makeOwn":"Mach dir deine eigene Website",
 "cat.0":"Essen und Trinken",
 "cat.1":"Café",
 "cat.10":"Kosmetik",
 "cat.11":"Gesundheit",
 "cat.12":"Fitness",
 "cat.13":"Nachhilfe",
 "cat.14":"Musikunterricht",
 "cat.15":"Fotografie",
 "cat.16":"Kunst",
 "cat.17":"Handgemachtes",
 "cat.18":"Reparatur",
 "cat.19":"Autopflege",
 "cat.2":"Bäckerei",
 "cat.20":"Umzüge",
 "cat.21":"Fahrradladen",
 "cat.22":"Laden",
 "cat.23":"Tierbetreuung",
 "cat.24":"Kinderbetreuung",
 "cat.25":"Veranstaltungen",
 "cat.26":"Ferienwohnung",
 "cat.27":"Verein oder Gruppe",
 "cat.28":"Anderes",
 "cat.3":"Marktstand",
 "cat.4":"Hausmeisterdienst",
 "cat.5":"Sanitär",
 "cat.6":"Elektroarbeiten",
 "cat.7":"Garten",
 "cat.8":"Reinigung",
 "cat.9":"Friseursalon",
 "feed.aPost":"Ein Beitrag",
 "feed.hear":"Neue Beiträge mitbekommen",
 "feed.latest":"Neueste Beiträge",
 "feed.none":"Noch keine Beiträge.",
 "feed.reader":"Du nutzt einen Feedreader? Gib ihm diese Adresse: {address}",
 "feed.thisSite":"diese Website",
 "feed.title":"Newsfeed",
 "feed.what":"Das ist der Newsfeed von {name}. Er ist für Apps gedacht: Ein Feedreader oder die PocketWeb-App ruft ihn ab und meldet dir neue Beiträge. Du musst ihn hier nicht lesen.",
 "follow.asks":"Die App öffnet sich und fragt zur Sicherheit nach. Tipp dort auf „Folgen“. Neue Beiträge findest du dann unter „Websites, denen ich folge“. Die andere Seite erfährt nur, dass ihre Neuigkeiten gelesen wurden, nicht von wem.",
 "follow.feed":"Du nutzt einen Feedreader? Der Feed der Website ist {address}",
 "follow.getTitle":"Noch keine App?",
 "follow.getText":"Die App ist eine kostenlose Testversion. Auf Android kannst du sie jetzt schon installieren, fürs iPhone gibt es eine Warteliste.",
 "follow.get":"PocketWeb holen",
 "follow.h1":"Einer Website folgen",
 "follow.inApp":"In der App folgen",
 "follow.means":"Wenn du {site} folgst, erfährst du von neuen Beiträgen, ohne selbst nachzusehen.",
 "follow.news":"Oder öffne <a href=\"{feed}\">die Neuigkeiten der Website</a> und schau ab und zu vorbei. Dort stehen immer die neuesten Beiträge.",
 "follow.which":"In diesem Link fehlt, um welche Website es geht. Tipp auf „Dieser Website folgen“ ganz unten auf der Website.",
 "form.contact":"Telefon oder E-Mail",
 "form.dateIf":"Datum, falls du schon eins hast",
 "form.message":"Nachricht",
 "form.name":"Dein Name",
 "form.preferredDay":"Wunschtag (freiwillig)",
 "form.send":"Anfrage senden",
 "form.still":"Du kannst deine Anfrage trotzdem abschicken. Sie wird hier aufgehoben und erreicht {who}, sobald die Website wieder online ist.",
 "form.trap":"Dieses Feld leer lassen",
 "gone.h1":"Diese Website wurde entfernt",
 "gone.title":"Entfernt",
 "gone.why":"Sie hat gegen <a href=\"{rules}\">die Regeln</a> von PocketWeb verstoßen und ist deshalb hier nicht mehr erreichbar.",
 "kept.link":"Was gespeichert wird",
 "kind.0":"Rückruf anfragen",
 "kind.1":"Termin anfragen",
 "kind.10":"Besuch anfragen",
 "kind.2":"Zusammenarbeit anfragen",
 "kind.3":"Uns buchen",
 "kind.4":"Tisch reservieren",
 "kind.5":"Auftragsarbeit anfragen",
 "kind.6":"Anfrage senden",
 "kind.7":"Zu- oder absagen",
 "kind.8":"Mitmachen",
 "kind.9":"Bestellen",
 "land.c1":"Geöffnet, wenn du da bist",
 "land.c1p":"Ist dein Handy aus, sehen deine Gäste, wann du zuletzt online warst, und deine Notiz, zum Beispiel „Samstag ab 8 Uhr wieder da“. Wer möchte, klopft an, und du bekommst eine Benachrichtigung.",
 "land.c2":"Gehört dir, ganz ohne Konto",
 "land.c2p":"Keine Anmeldung, kein Passwort. Der Schlüssel zu deiner Website liegt auf deinem Handy, und deine Texte und Fotos bleiben auch dort.",
 "land.c3":"Sieh, was gelesen wird",
 "land.c3p":"Verfolge live, wie deine Website besucht wird, folge anderen Websites und schreibt euch gegenseitig ins Gästebuch.",
 "land.c4":"Wie gemacht für kleine Betriebe",
 "land.c4p":"Knöpfe für Anrufe und WhatsApp, Preislisten, Öffnungszeiten, Rückrufwünsche und ein kostenloser Eintrag im Verzeichnis für deinen Ort.",
 "land.came":"Du kommst von einer Website, die mit PocketWeb gemacht ist.",
 "land.cameNamed":"Du kommst von {link}, einer Website, die mit PocketWeb gemacht ist.",
 "land.eyebrow":"Deine Ecke im Internet",
 "land.first":"Lust auf deine eigene Website?",
 "land.h1":"Deine Website. <em>In deiner Hosentasche.</em>",
 "land.how":"So geht’s",
 "land.howH2":"Aussuchen, schreiben, teilen.",
 "land.install":"Testversion installieren",
 "land.installHow":"Für Android ab Version 8. Öffne die Datei, sobald sie geladen ist. Android fragt einmal, ob dein Browser Apps installieren darf. <a href=\"{link}\">Mehr zu dieser Version</a>.",
 "land.listFor":"Fürs iPhone oder wenn du lieber auf Google Play wartest.",
 "land.lead":"Mach dir in wenigen Minuten eine echte Website, direkt auf dem Handy. Sie läuft auch dort: Solange dein Handy an ist, ist sie online. Und sie gehört dir, ganz ohne Konto.",
 "land.maya":"Mayas Garten",
 "land.mayaLine":"Tomaten, Brot und was diese Woche Saison hat.",
 "land.openNow":"Jetzt offen",
 "land.s1":"Such dir etwas aus",
 "land.s1p":"Laden, Band, Lebenslauf, Hochzeit oder einfach eine Seite für deine Freunde: Du bekommst eine fertige Website zum Loslegen.",
 "land.s2":"Mach sie zu deiner",
 "land.s2p":"Tipp auf einen Text, um ihn zu ändern. Dazu kommen Fotos, Preise, Öffnungszeiten oder ein Gästebuch, ganz ohne Programmieren und ohne Computer.",
 "land.s3":"Teil den Link",
 "land.s3p":"Deine Website bekommt eine kurze Adresse und einen QR-Code. Sie öffnet sich in jedem Browser.",
 "land.testers":"<b>Die App ist eine Testversion und kostenlos.</b> Auf Android kannst du sie jetzt schon installieren.",
 "land.testing":"Installier jetzt die Testversion für Android oder trag dich für iPhone und Google Play in die Warteliste ein.",
 "land.thanks":"Sobald du die App und eine eigene Website hast, öffne diese Seite noch einmal auf deinem Handy und <a href=\"{link}\">bedank dich bei der Website, die dir PocketWeb gezeigt hat</a>. Der PocketWeb-Hinweis unter ihren Seiten wird dann zu einer kleinen Zeile, und sie kann am Tag mehr Gäste empfangen, bevor sie pausiert.",
 "land.title":"PocketWeb: deine Website, direkt vom Handy",
 "land.why":"Was anders ist",
 "land.whyH2":"Sie läuft wirklich auf deinem Handy.",
 "lang.name":"Deutsch",
 "near.all":"Alle",
 "near.another":"Anderer Ort",
 "near.country":"Land (zwei Buchstaben, zum Beispiel DE)",
 "near.find":"Betriebe finden",
 "near.lead":"Friseursalons, Bäckereien, Elektro- und Sanitärbetriebe, Gartenpflege, Nachhilfe, Yogakurse, Selbstgemachtes, Chöre und Vereine: kleine Betriebe und Gruppen, deren Website auf dem eigenen Handy läuft. Such nach deinem Ort.",
 "near.lookTown":"Ort suchen",
 "near.more":"Mehr",
 "near.none":"Noch ist niemand eingetragen.",
 "near.noneHere":"Hier ist noch niemand eingetragen.",
 "near.open":"Website öffnen",
 "near.owners":"Betriebe tragen sich in der PocketWeb-App selbst ein und können sich jederzeit wieder austragen. Der Eintrag wird im Verzeichnis gespeichert, damit man ihn findet.",
 "near.previous":"Vorige Seite",
 "near.tag":"Verzeichnis",
 "near.title":"Betriebe vor Ort",
 "near.town":"Ort",
 "near.towns":"Orte mit den meisten Einträgen",
 "near.unchecked":"Die Einträge stammen von den Betrieben selbst und werden nicht geprüft. Stimmt etwas nicht? Nutz „Missbrauch melden“.",
 "nf.text":"Diese Seite gibt es hier nicht.",
 "nf.address":"Unter dieser Adresse gibt es nichts. Vielleicht ist der Link unvollständig oder enthält einen Tippfehler.",
 "nf.home":"Zur Startseite von PocketWeb",
 "nf.title":"Nicht gefunden",
 "no.failed":"Die Anfrage konnte nicht gesendet werden. Versuch es später noch einmal.",
 "no.fill":"Bitte gib deinen Namen, eine Telefonnummer oder E-Mail und eine Nachricht an.",
 "no.long":"Diese Anfrage ist zu lang. Erlaubt sind 40 Zeichen für den Namen, 80 für Telefon oder E-Mail und 500 für die Nachricht.",
 "no.notHere":"Diese Website gibt es hier nicht, deshalb wurde die Anfrage nicht gesendet.",
 "no.thirty":"Diese Website hat heute schon dreißig Anfragen bekommen, mehr sind an einem Tag nicht möglich. Versuch es bitte morgen wieder.",
 "no.title":"Nicht gesendet",
 "no.tooMany":"Von deiner Internetverbindung kamen gerade zu viele Anfragen. Versuch es in einer Minute noch einmal.",
 "no.unreadable":"Diese Anfrage war nicht lesbar.",
 "noSite.text":"In ein paar Minuten machst du dir auf dem Handy eine eigene. Dann kannst du in Gästebücher schreiben, anklopfen und anderen folgen. Die App ist eine kostenlose Testversion: Installier sie jetzt auf Android oder trag dich fürs iPhone in die Warteliste ein.",
 "noSite.title":"Noch keine Website?",
 "noSiteHere.text":"Diesen Namen hat noch keine Website.",
 "noSiteHere.title":"Hier gibt es keine Website",
 "off.h1":"Diese Website ist vorerst offline",
 "off.title":"Vorerst offline",
 "off.titleNamed":"{name} ist vorerst offline",
 "off.why":"Sie wurde vorübergehend abgeschaltet. Sobald sie zurück ist, findest du sie wieder unter dieser Adresse.",
 "pitch":"Mach dir auch eine",
 "quote":"„{text}“",
 "reason.harassment":"Belästigung",
 "reason.illegal":"Rechtswidrige Inhalte",
 "reason.impersonation":"Gibt sich als jemand anderes aus",
 "reason.other":"Etwas anderes",
 "reason.scam":"Betrug oder Phishing",
 "report.kept":"Wir speichern nur eine verschlüsselte Form deiner Internetadresse, um wiederholte Meldungen zu erkennen.",
 "report.lead":"Betrügt eine Website, gibt sie sich als jemand anderes aus, belästigt sie Menschen oder verstößt sie gegen das Gesetz? Dann melde sie hier. Verstößt sie gegen <a href=\"{rules}\">die Regeln</a>, kann sie entfernt werden. Wer die Website betreibt, erfährt nicht, von wem die Meldung kam.",
 "report.link":"Missbrauch melden",
 "report.note":"Möchtest du noch etwas dazu sagen? (freiwillig)",
 "report.read":"Deine Meldung ist angekommen. Jede Meldung wird gelesen. Verstößt eine Website gegen die Regeln, kann sie entfernt werden.",
 "report.rules":"Die Regeln",
 "report.send":"Meldung senden",
 "report.sent":"Meldung gesendet",
 "report.short":"Melden",
 "report.what":"Was stimmt nicht?",
 "report.which":"In diesem Link fehlt, um welche Website es geht. Tipp auf „Missbrauch melden“ ganz unten auf der Website.",
 "rest.h1":"Diese Website macht Pause",
 "rest.title":"Pause",
 "rest.why":"Sie hatte heute sehr viele Gäste, und ein Handy schafft an einem Tag nur eine begrenzte Menge. Ab Mitternacht (UTC) ist sie wieder da.",
 "sent.day":"Tag: {day}",
 "sent.people":"Personen: {n}",
 "sent.time":"Uhrzeit: {time}",
 "sent.title":"Das hast du geschickt",
 "sent.urgent":"Dringend",
 "shell.description":"PocketWeb: eine echte Website, die auf deinem Handy läuft. In wenigen Minuten gemacht, per Link geteilt und online, solange dein Handy an ist.",
 "shell.findLocal":"Betriebe vor Ort finden",
 "shell.footer":"PocketWeb. Kleine Websites, direkt vom Handy.",
 "shell.howRules":"Funktionsweise und Regeln",
 "shell.joinList":"Auf die Warteliste",
 "shell.leaveList":"Warteliste verlassen",
 "shell.madeWithRules":"Gemacht mit PocketWeb: Funktionsweise und Regeln",
 "shell.main":"Hauptmenü",
 "shell.skip":"Zum Inhalt springen",
 "shell.whoRuns":"Wer dahintersteckt (Impressum)",
 "shell.code":"Quellcode auf GitHub",
 "sign.button":"Mit der PocketWeb-App eintragen",
 "sign.need":"<b>Für einen Eintrag brauchst du eine eigene Website mit PocketWeb.</b> Du hast noch keine? Das kannst du trotzdem tun:",
 "sign.onlyApp":"Dieser Knopf funktioniert nur auf einem Handy, auf dem PocketWeb installiert ist. In anderen Browsern passiert nichts.",
 "sign.title":"Ins Gästebuch schreiben",
 "sign.what":"In dieses Gästebuch schreiben andere PocketWeb-Websites. Jeder Eintrag ist von der Website signiert, von der er kommt, und verlinkt sie. So gibt es keinen Spam und keine erfundenen Namen, und du siehst immer, wer was geschrieben hat. Jeder Eintrag wird gelesen, bevor er erscheint.",
 "sign.withApp":"Du hast die App und deine Website auf diesem Handy? Dann tipp auf den Knopf. Die App öffnet sich, und dein Eintrag wird mit dem Namen deiner Website signiert.",
 "terms.edge":"zehn Minuten",
 "terms.title":"Wie PocketWeb funktioniert und welche Regeln gelten",
 "thanks.away":"Gerade ist niemand da. Deine Anfrage wird hier aufgehoben und kommt an, sobald die Website wieder online ist. Dann wird sie gelesen, und du bekommst eine Antwort.",
 "thanks.awayNamed":"{name} ist gerade nicht da. Deine Anfrage wird hier aufgehoben und kommt an, sobald die Website wieder online ist. Dann wird sie gelesen, und du bekommst eine Antwort.",
 "thanks.keptThere":"Sobald die Anfrage auf dem Handy angekommen ist, wird sie hier gelöscht.",
 "thanks.onItsWay":"Deine Anfrage ist unterwegs und erreicht {who} in Kürze. Dann bekommst du eine Antwort.",
 "thanks.title":"Danke",
 "thanks.waits":"Ist das Handy gerade aus, heben wir die Anfrage so lange hier auf. Danach liegt sie nur noch auf dem Handy.",
 "the.owner":"die Person, der die Website gehört",
 "the.site":"die Website",
 "way.call":"{to} anrufen",
 "way.email":"E-Mail an {to}",
 "with.title":"Mit der PocketWeb-App",
 "without.ask":"Du möchtest {who} etwas fragen? Nutz <a href=\"{form}\">das Anfrageformular auf der Website</a>.",
 "without.bookmark":"Speicher {link} als Lesezeichen oder leg die Website auf deinen Startbildschirm (beides geht über das Menü deines Browsers) und schau ab und zu vorbei.",
 "without.title":"Ohne die App",
 "without.ways":"Diese Möglichkeiten gibt es auch:",
 "wl.again":"<a href=\"/#list\">Zurück und noch einmal versuchen</a>.",
 "wl.back":"Zurück zu PocketWeb",
 "wl.badEmail":"Mit dieser E-Mail-Adresse stimmt etwas nicht",
 "wl.badNumber":"Mit dieser Nummer stimmt etwas nicht",
 "wl.deleted":"Falls diese E-Mail-Adresse auf der Warteliste stand, ist sie jetzt gelöscht, zusammen mit der Handynummer.",
 "wl.deletedAtOnce":"Deine E-Mail-Adresse und deine Nummer werden sofort gelöscht.",
 "wl.digits":"Schreib nur Ziffern, am besten mit Ländervorwahl, zum Beispiel +49 151 2345678.",
 "wl.email":"E-Mail",
 "wl.emailExample":"du@example.com",
 "wl.first":"Sei einer der Ersten!",
 "wl.join":"Auf die Warteliste",
 "wl.joinedWith":"Mit welcher E-Mail-Adresse stehst du auf der Liste?",
 "wl.minute":"Versuch es bitte in einer Minute noch einmal.",
 "wl.mobile":"Handynummer (freiwillig)",
 "wl.near":"Betriebe in deiner Nähe finden",
 "wl.off":"Du stehst nicht mehr auf der Liste",
 "wl.on":"Du stehst auf der Liste",
 "wl.oneMessage":"Du bekommst eine einzige Nachricht, sobald es für dich losgeht. Darin steht, wie du an die App kommst. Kein Newsletter, und wir geben deine Daten nicht weiter. Du kannst die <a href=\"/waitlist/leave\">Warteliste jederzeit verlassen</a>.",
 "wl.optional":"Freiwillig. Lass das Feld einfach leer, wenn du keine angeben möchtest.",
 "wl.takeOff":"Von der Liste streichen",
 "wl.tooMany":"Zu viele Anfragen",
 "wl.write":"Wir schreiben dir, sobald die App für dein Handy bereit ist.",
 "wl.yourPhone":"Dein Handy",
 // Statuszeilen, während ein Anklopfen wartet (die Abwesenheitsseite).
 "lines":[
"die Funkmasten werden nach dem richtigen abgesucht",
"auf dem falschen Kontinent geklopft, wir drehen um",
"ein Leuchtturm wird nach dem Weg gefragt",
"das Klopfen zieht seine Reiseschuhe an",
"wir folgen dem Klang einer fernen Türklingel",
"kurz geprüft, wo oben ist",
"das Klopfen ist am Meer links abgebogen",
"die Fingerknöchel werden aufgewärmt",
"eine vorbeiziehende Wolke leiht uns eine Karte",
"die Türen in dieser Straße werden gezählt",
"das Klopfen ist höflich und wartet, bis es dran ist",
"ein Windstoß trägt das Klopfen über die Hügel",
"der richtige Pass über die Berge wird gesucht",
"das Klopfen bleibt kurz stehen und genießt die Aussicht",
"ein paar Kabel zu viel werden entwirrt",
"das Klopfen geht über eine sehr lange Brücke",
"erst die Haustür, dann die Seitentür",
"eine Möwe soll es weitersagen",
"das Klopfen ist auf einen vorbeifliegenden Satelliten gesprungen",
"die alte Klopftechnik wird abgestaubt",
"der erste Teil des Rhythmus wird geklopft",
"das Klopfen geht sicherheitshalber einmal um den Block",
"ein ganz kleines Echo findet den Weg zurück",
"eine winzige Welle rollt übers Meer",
"das Klopfen hat sich im Tunnel verlaufen und tastet sich hinaus",
"die ruhige Straße mit der richtigen Hausnummer wird gesucht",
"das Klopfen läuft über eine Wiese voller Pusteblumen",
"das Wetter an der nächsten Antenne wird geprüft",
"das Klopfen wartet, bis sich ein freundlicher Nebel lichtet",
"ganz leise geklopft, falls jemand schläft",
"das Klopfen steigt einen hohen Hügel hinauf",
"eine Brieftaube wurde gefragt, sie hatte keine Zeit",
"die Klingel ist gefunden, sie wird geputzt",
"das Klopfen nimmt die Abkürzung durch den Park",
"ein Fährmann bringt das Klopfen ans andere Ufer",
"die Hausnummern werden mit der Taschenlampe gelesen",
"das Klopfen sucht noch das richtige Fenster",
"noch ein Funkloch, gleich ist es vorbei",
"das Klopfen hat einen Umweg über die Sterne genommen",
"fast da, nur noch eine Treppe"
],
 "terms.body":termsDe
};
