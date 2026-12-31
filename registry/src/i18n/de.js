// Die Wörter des Relays auf Deutsch: dieselben Schlüssel wie en.js (src/words.js erklärt das Format). Du-Form, kurze Sätze;
// die Regeln (terms.body) formell-neutral und maßgeblich, das Impressum unpersönlich.
import {PROVIDER} from '../terms.js';
// Die Regeln auf Deutsch: dieselben Aussagen wie terms.js (Englisch), in derselben Reihenfolge. Diese Fassung ist maßgeblich.
// Formell-neutral, ohne Anrede-Wechsel: „Sie“ nur, wo eine Anrede nötig ist. Die Zahlen kommen aus src/index.js.
const termsDe=({day,video,bonusDay,bonusMaxDay,bonusVideo,bonusMaxVideo,edge})=>{const n=x=>x.toLocaleString('de-DE');const P=PROVIDER;return '<h1>So funktioniert PocketWeb, und die Regeln</h1>'+
'<p><small>Diese Seite gibt es auch auf Englisch (<a href="?lang=en" hreflang="en">English version</a>). Maßgeblich ist die deutsche Fassung.</small></p>'+
'<div class="card"><h2 id="short">Kurz gesagt</h2><ul>'+
'<li><b>Was es ist:</b> eine App, die auf dem Handy eine Website erstellt und sie von dort ausliefert. Besucherinnen und Besucher öffnen sie unter <b>pocketweb.party</b>, einem kleinen Dienst dazwischen, der jeden Besuch an das Handy weitergibt und die Seite zurückbringt. Diesen Dienst nennen wir <b>das Relay</b>. Ein Konto ist nicht nötig.</li>'+
'<li><b>Was auf dem Handy bleibt:</b> die Seiten, Fotos und Beiträge sowie die Einträge und Anfragen, die andere schicken. Nichts davon wird zum Aufbewahren hochgeladen.</li>'+
'<li><b>Was wir speichern:</b> wie die Website zu erreichen ist, ihren Kurznamen, Besuchszahlen der letzten 30 Tage und den Verzeichniseintrag, falls er eingeschaltet ist. Nachrichten warten hier nur, solange das Handy aus ist.</li>'+
'<li><b>Wenn das Handy aus ist:</b> Gäste sehen eine kurze Seite, die das sagt, mit der hinterlassenen Notiz, falls es eine gibt. Hat die Website ein Anfrageformular, kann es trotzdem abgeschickt werden; die Anfrage wartet auf das Handy. Gäste können auch auf <b>Anklopfen</b> tippen: Das schickt dem Handy eine Benachrichtigung, dass jemand da war, ohne Nachricht und ohne Angaben über die Person.</li>'+
'<li><b>Was es kostet:</b> derzeit nichts. PocketWeb ist kostenlos, solange es neu ist. Ändert sich das, wird es vorher in der App gesagt, und eine Website, die schon online ist, wird deswegen nicht ohne Vorwarnung abgeschaltet.</li>'+
'<li><b>Wer es betreibt:</b> '+P.company+', eine kleine Firma in Bretten, Deutschland. <a href="#who">Anschrift und Kontakt</a>.</li>'+
'<li><b>Wie man aufhört:</b> die Website in der App offline nehmen, den Verzeichniseintrag ausschalten, die Warteliste verlassen. Jedes davon wirkt sofort.</li>'+
'</ul></div>'+
'<p>Die Einzelheiten folgen. Sie beschreiben den Dienst so, wie er heute gebaut ist.</p>'+
'<p class="links"><a href="#rules">Die Regeln</a><a href="#names">Kurznamen</a><a href="#phone">Was auf dem Handy bleibt</a><a href="#relay">Was das Relay speichert</a><a href="#away">Wenn das Handy aus ist</a><a href="#limits">Tägliche Grenzen</a><a href="#leave">Wie man aufhört</a><a href="#who">Wer PocketWeb betreibt</a></p>'+

'<h2 id="rules">Die Regeln</h2>'+
'<p>Websites auf PocketWeb dürfen nicht genutzt werden für Betrug oder Phishing, um sich als eine andere Person oder Firma auszugeben, für rechtswidrige Inhalte, für Belästigung, für Hass, für sexuelle Inhalte, für verherrlichte Gewalt oder für Schadsoftware.</p>'+
'<p>Jede und jeder kann eine Website über den Link „Missbrauch melden“ unten auf ihren Seiten melden. Die Menschen, die PocketWeb betreiben, lesen die Meldungen. Eine Website, die gegen diese Regeln verstößt, kann entfernt werden: Das Relay gibt dann keine Besuche mehr an sie weiter, ihr Kurzname wird zurückgehalten und ihr Verzeichniseintrag gelöscht.</p>'+

'<h2 id="names">Kurznamen</h2>'+
'<p>Ein Kurzname wie <b>anna.pocketweb.party</b> wird in der Reihenfolge der Anfragen vergeben, einer pro Website. Er besteht aus 3 bis 32 Kleinbuchstaben, Ziffern oder Bindestrichen. Namen bekannter Marken, von Banken, Zahlungs- und Behördendiensten und Wörter wie „login“ oder „support“ lassen sich nicht sichern.</p>'+
'<p><b>Ein Kurzname bleibt bestehen.</b> Er läuft nicht ab und wird nicht entzogen, weil das Handy aus ist oder länger nichts gepostet wurde. Aufgegeben wird er nur, indem in der App ein anderer Name gewählt wird.</p>'+
'<p>Die Menschen, die PocketWeb betreiben, können einen Namen in zwei Fällen von Hand zurücknehmen: Die Website wurde wegen eines Verstoßes gegen die Regeln oben entfernt, oder der Name ist der Name oder die Marke einer anderen Person oder Firma. Der lange Link (pocketweb.party/s/ und die Nummer der Website) funktioniert weiter, wenn ein Name wechselt, außer die Website wurde entfernt.</p>'+

'<h2 id="phone">Was auf dem Handy bleibt</h2>'+
'<ul><li>Die Seiten, Texte, Fotos, Videos und Beiträge sowie die Entwürfe. Änderungen sehen Gäste erst, wenn auf „Veröffentlichen“ getippt wird; ein Beitrag, ein freigegebener Gästebucheintrag und eine Website von Freunden, die auf die eigene gesetzt wird, gehen von selbst online, und zwar nur diese eine Änderung.</li><li>Gästebucheinträge und Rückrufbitten, sobald sie das Handy erreicht haben, und wer angeklopft hat.</li><li>Die Websites, denen man folgt.</li><li>Der Schlüssel, der zeigt, dass die Website einem gehört. Die App zeigt seine 24 Wiederherstellungswörter und speichert eine Sicherungsdatei: das Menü öffnen (die drei Punkte oben) und auf „Wenn du dein Handy verlierst“ tippen. Ohne sie bedeutet ein verlorenes Handy eine verlorene Website.</li></ul>'+
'<p>Nichts davon wird zum Aufbewahren hochgeladen. Eine Seite geht durch das Relay, wenn jemand sie besucht; Kopien werden höchstens '+edge+' auf Servern von Cloudflare in der Nähe der Besucherin oder des Besuchers aufbewahrt (Cloudflare ist die Firma, auf deren Rechnern das Relay läuft; viele Websites nutzen sie), damit eine viel besuchte Seite nicht für jeden Aufruf das Handy fragt.</p>'+

'<h2 id="relay">Was das Relay speichert, genau</h2>'+
'<div class="card"><h3>Zu jeder Website</h3><ul>'+
'<li>Ihren öffentlichen Schlüssel und eine signierte Notiz, wie sie zu erreichen ist: ihre Adresse, eine Versionsnummer und von wann bis wann die Notiz gilt. Eine Notiz gilt höchstens sechs Stunden und wird einen Tag nach ihrem Ablauf gelöscht.</li>'+
'<li>Wann die Website zum ersten Mal gesehen wurde. Bleibt gespeichert.</li>'+
'<li>Ihren Kurznamen, falls sie einen hat, und wann er gesichert wurde.</li>'+
'<li>Bei einem Umzug zu einem anderen Anbieter: die unterschriebene Notiz mit der neuen Adresse, damit alte Links und Follower dorthin finden. Sie bleibt, bis die Website zurückkommt.</li>'+
'<li>Ihren Verzeichniseintrag, nur wenn er eingeschaltet ist: Kategorie, Land, bis zu drei Orte, eine Zeile, der Titel der Website, wann er sich geändert hat und wann die Website zuletzt online war. Gelöscht, wenn er ausgeschaltet wird, wenn die Website 90 Tage nicht online war oder wenn die Website entfernt wird.</li>'+
'<li>Ob die Website offline genommen wurde und seit wann, damit das Verzeichnis den Eintrag weglässt, bis die Website zurück ist. Gelöscht, wenn sie zurück ist.</li>'+
'<li>Welche Website einem PocketWeb gezeigt hat, falls man das angegeben hat. Wer PocketWeb über die Website einer befreundeten Person gefunden hat, kann diese Website in der App nennen („Hat dir die Website von Freunden PocketWeb gezeigt?“); diese Website wird dann so vermerkt, dass sie die neue gebracht hat, und bekommt dafür Platz für mehr Besuche und einen kleineren PocketWeb-Hinweis. Bleibt gespeichert.</li>'+
'<li>Für die Verbindung zum Handy: wann es zuletzt online war, den Code, mit dem das Relay dem Handy eine Benachrichtigung schicken kann, wenn jemand anklopft, die Abwesenheitsnotiz und Öffnungszeiten, falls eingetragen, und die Versionsnummer der Website, damit Gäste die neueste Seite bekommen. Außerdem, was die Seiten für Abwesenheit, Offline und Dank von der Website zeigen: ihren Titel und das Zeichen davor, ihre Farben, die Art ihrer Schriften (etwa Serifenschrift oder Handschrift), bis zu drei Knöpfe zum Anrufen, für WhatsApp oder E-Mail, die die Website zeigt, mit ihren Worten, welche Seite ihr Anfrageformular hat, welche Art Anfrage es ist, welchen Namen das Formular bekommen hat und mit welchen Worten es nach einem Datum fragt, und ob es nach einem Tag fragt, wo ihr oberstes Foto liegt (für die Vorschau, wenn der Link geteilt wird) und in welcher Sprache die Website ist.</li>'+
'<li>Besuchszahlen der letzten 30 Tage: Besuche, Gäste, Besuche während der Abwesenheit, Anklopfen, Abrufe des Newsfeeds, Besuche und Lesende pro Seite und wie viele Gäste über den Freunde-Block einer anderen Website gekommen sind und wie viele der eigene an jede befreundete Website geschickt hat. Ein Gast wird mit einer verschlüsselten Form seiner Internetadresse und seines Browsers gezählt, die sich jeden Tag ändert, also einmal am Tag; die Liste eines Tages wird an einem späteren Tag geleert, und wer es war, wird nie gespeichert. Solange das Handy online ist, erfährt es außerdem in dem Moment, welche Seite gerade gelesen wird (nicht von wem), für „gerade jetzt“ und die Hinweise des Tages; das Relay behält davon nichts.</li>'+
'<li>Wie viel von der heutigen Grenze die Website verbraucht hat, wie viele Websites sie gebracht hat und die Links der letzten zehn.</li>'+
'<li>Solange das Handy aus ist, und nur bis es zurück ist: bis zu 20 Anklopfer, neue Folgende, Herzen und Freunde-Hinweise von anderen Websites (ihr Name und Link, bei einem Herz auch welcher Beitrag), bis zu 20 Rückrufbitten (Name, Telefonnummer oder E-Mail und Nachricht, die die Person eingegeben hat) und bis zu 20 Gästebucheinträge. Sie werden dem Handy übergeben, wenn es sich verbindet, und dann im Relay gelöscht.</li>'+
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
'<p>Andernfalls sehen Gäste eine Seite, die sagt, dass die Website gerade weg ist, wann das Handy zuletzt online war und die Abwesenheitsnotiz und Öffnungszeiten, falls eingetragen. Wurde die Website selbst offline genommen, sagt die Seite, dass sie vorerst offline ist, mit der Abwesenheitsnotiz, und bietet kein Anklopfen an. Sonst können Gäste anklopfen: Das Handy bekommt eine Benachrichtigung, höchstens eine alle zehn Minuten, egal wie viele anklopfen. Auf beiden Seiten bietet eine Website mit Anfrageformular es noch einmal an, mit denselben Feldern, und die Anfrage wartet auf das Handy. Anklopfer, Rückrufbitten und Gästebucheinträge warten auf das Handy wie oben beschrieben; die ältesten fallen weg, sobald es mehr als 20 sind.</p>'+

'<h2 id="limits">Tägliche Grenzen</h2>'+
'<p>Tage werden in UTC gezählt.</p><ul>'+
'<li>Das Handy einer Website beantwortet bis zu '+n(day)+' Anfragen am Tag (eine Seite mit ihren Bildern sind ein paar Anfragen) und '+n(video)+' Videostücke (ein Videoaufruf sind etwa fünfzig). Jede Website, die sie gebracht hat, fügt '+n(bonusDay)+' und '+n(bonusVideo)+' hinzu, bis zu '+n(bonusMaxDay)+' und '+n(bonusMaxVideo)+' mehr. Danach ruht die Website bis Mitternacht. Kopien in der Nähe der Gäste zählen nicht.</li>'+
'<li>Neue Kurznamen: 3 am Tag von einer Internetverbindung.</li>'+
'<li>Gästebucheinträge: 20 am Tag von einer Website.</li>'+
'<li>Anklopfen als Website: einmal am Tag bei derselben Website, 30-mal am Tag insgesamt.</li>'+
'<li>Rückrufbitten: 30 am Tag an eine Website.</li>'+
'<li>Änderungen im Verzeichnis: 5 am Tag für eine Website.</li>'+
'<li>Angeben, wer einem PocketWeb gezeigt hat: einmal pro Website, innerhalb von 14 Tagen nach ihrem ersten Tag, und für 3 Websites am Tag von einer Internetverbindung.</li>'+
'</ul>'+

'<h2 id="leave">Wie man aufhört</h2><ul>'+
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
'<p>An diese Adresse kann zu allem rund um PocketWeb geschrieben werden, auch mit der Bitte, zu löschen, was das Relay über eine Website speichert.</p>';};

const hostTermsDe=({host,operator,contact,day,edge})=>'<h1>So funktioniert dieser Anbieter, und die Regeln</h1>'+
'<div class="card"><h2 id="short">Kurz gesagt</h2><ul>'+
'<li><b>Was es ist:</b> '+host+' reicht Besuche an Websites weiter, die auf den Handys ihrer Besitzerinnen und Besitzer liegen, gemacht mit der App PocketWeb. Es gibt mehrere solche Anbieter; jeden betreibt jemand anderes.</li>'+
'<li><b>Was auf dem Handy bleibt:</b> Seiten, Fotos, Beiträge und die Nachrichten und Anfragen, die Leute schicken.</li>'+
'<li><b>Was dieser Anbieter speichert:</b> wie eine Website zu erreichen ist, ihren Kurznamen oder ihre eigene Domain, Besuchszahlen für 30 Tage und einen Eintrag im Verzeichnis, wenn er eingeschaltet ist. Nachrichten warten hier nur, solange ein Handy aus ist.</li>'+
'<li><b>So gehst du weg:</b> Die App kann eine Website zu einem anderen Anbieter umziehen. Dieser hier schickt Gäste dann an die neue Adresse weiter.</li></ul></div>'+
'<h2 id="rules">Die Regeln</h2>'+
'<p>Websites hier dürfen nicht für Betrug oder Phishing, das Auftreten als andere Person oder Firma, illegale Inhalte, Belästigung, Hass, sexuelle Inhalte, verherrlichte Gewalt oder Schadsoftware genutzt werden. Jeder kann eine Website über „Missbrauch melden“ unten auf ihren Seiten melden. Wer diesen Anbieter betreibt, liest die Meldungen und kann eine Website entfernen.</p>'+
'<h2 id="relay">Was dieser Anbieter genau speichert</h2><ul>'+
'<li>Zu jeder Website: ihren öffentlichen Schlüssel und eine signierte Notiz, wie sie zu erreichen ist (höchstens sechs Stunden gültig), wann sie zuerst gesehen wurde, ihren Kurznamen und ihre eigene Domain, ihren Eintrag im Verzeichnis, ob sie offline genommen wurde, welche Website sie mitgebracht hat, und für die Seiten, die für sie einspringen, wenn das Handy aus ist: Titel, Farben, Schriften und Kontaktknöpfe.</li>'+
'<li>Ist eine Website umgezogen: ihre neue Adresse, von ihr selbst signiert, damit alte Links weiter funktionieren.</li>'+
'<li>Besuchszahlen für 30 Tage. Ein Gast wird mit einer verschlüsselten Form von Internetadresse und Browser gezählt, die sich täglich ändert; wer es war, wird nicht gespeichert.</li>'+
'<li>Solange ein Handy aus ist: je bis zu 20 Klopfzeichen, Anfragen und Gästebucheinträge, gelöscht, sobald das Handy sie hat.</li>'+
'<li>Kopien von Seiten für höchstens '+edge+', damit eine gut besuchte Seite nicht jedes Mal das Handy fragt. Höchstens '+day.toLocaleString('de-DE')+' Anfragen am Tag gehen an ein Handy.</li>'+
'<li>Meldungen mit einer verschlüsselten Form der Internetadresse, von der sie kamen, und entfernte Websites mit dem Grund.</li>'+
'<li>Zwei kleine Cookies: <code>pw_lang</code> für die Sprache, die du hier gewählt hast, und <code>pw_own</code> für den Browser der Besitzerin oder des Besitzers, damit eigene Besuche nicht zählen.</li></ul>'+
'<h2 id="who">Wer diesen Anbieter betreibt</h2><p>'+(operator||'Wer diesen Anbieter betreibt, steht hier nicht. Überleg es dir gut, bevor du ihm deine Website anvertraust.')+(contact?'<br>'+contact:'')+'</p>'+
'<p><small>Die Macher von PocketWeb betreiben '+host+' nicht und können nicht sehen oder ändern, was hier passiert.</small></p>';
export default {
 "host.terms":hostTermsDe,
 "host.title":"Ein Zuhause für Websites, die auf Handys leben",
 "host.lead":"{host} reicht Besuche an Websites weiter, die mit der App PocketWeb gemacht sind. Die Seiten bleiben auf den Handys ihrer Besitzerinnen und Besitzer.",
 "host.use":"Zieh mit deiner Website hierher",
 "host.how":"Öffne in der App PocketWeb das Menü (die drei Punkte oben), tipp auf „Wo meine Website läuft“ und gib ein:",
 "host.run":"Betrieben von {operator}.",
 "host.noone":"Wer diesen Anbieter betreibt, steht hier nicht.",
 "ago.days":{"one": "vor {n} Tag", "other": "vor {n} Tagen"},
 "ago.hours":{"one": "vor {n} Stunde", "other": "vor {n} Stunden"},
 "ago.minutes":{"one": "vor {n} Minute", "other": "vor {n} Minuten"},
 "ago.moment":"gerade eben",
 "away.again":"Du kannst noch mal anklopfen.",
 "away.asSite":"Hast du eine eigene PocketWeb-Website? <a href=\"{link}\">Klopf in der App als deine Website an</a>, dann sieht man, wer es war.",
 "away.knock":"Anklopfen",
 "away.knockWhat":"Anklopfen schickt dem Handy eine Benachrichtigung. Sie enthält keine Nachricht und nichts über dich.",
 "away.knocked":"Du hast angeklopft. Wird aufgemacht, wird diese Seite zur Website.",
 "away.lastHere":"Sie war zuletzt {ago} da.",
 "away.lives":"Diese Website lebt auf einem Handy und ist offen, solange dieses Handy an ist.",
 "away.lookNow":"Jetzt nachschauen",
 "away.looks":"Diese Seite schaut alle 30 Sekunden wieder nach.",
 "away.never":"Unter dieser Adresse hat noch kein Handy eine Website geöffnet.",
 "away.openToday":"Heute geöffnet",
 "away.ownWords":"In eigenen Worten.",
 "away.pagesBack":"Die Seiten sind wieder da, wenn {name} zurück ist.",
 "away.pause":"Animation anhalten",
 "away.title":"Gerade nicht da",
 "away.titleNamed":"{name} ist gerade nicht da",
 "back.site":"Zurück zur Website",
 "back.to":"Zurück zu {name}",
 "bar.about":"Über diese Website",
 "bar.follow":"Folgen",
 "bar.followSite":"Dieser Website folgen",
 "bar.madeOnPhone":"Auf einem Handy gemacht, mit PocketWeb",
 "bar.madeWith":"Gemacht mit PocketWeb",
 "bar.makeOwn":"Mach deine eigene Website",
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
 "feed.hear":"Von neuen Beiträgen hören",
 "feed.latest":"Neueste Beiträge",
 "feed.none":"Noch keine Beiträge.",
 "feed.reader":"Du nutzt einen Feedreader? Gib ihm diese Adresse: {address}",
 "feed.thisSite":"diese Website",
 "feed.title":"Newsfeed",
 "feed.what":"Das ist der Newsfeed von {name}. Er ist für Apps gedacht: Ein Feedreader oder die PocketWeb-App schaut hinein und sagt dir, wenn etwas Neues erscheint. Hier lesen musst du ihn nicht.",
 "follow.asks":"Die App öffnet sich und fragt noch einmal; tipp dort auf „Folgen“. Neue Beiträge erscheinen dann unter „Websites, denen ich folge“. Auf der anderen Seite sieht man, dass die Neuigkeiten gelesen wurden, aber nicht von wem.",
 "follow.feed":"Du nutzt einen Feedreader? Der Feed der Website ist {address}",
 "follow.getTitle":"Noch keine App?",
 "follow.getText":"Die App ist gerade bei einer kleinen Gruppe zum Testen. Trag dich in die Warteliste ein, um sie zu bekommen; sie ist kostenlos.",
 "follow.get":"PocketWeb holen",
 "follow.h1":"Einer Website folgen",
 "follow.inApp":"In der App folgen",
 "follow.means":"Wenn du {site} folgst, hörst du von neuen Beiträgen, ohne selbst nachzuschauen.",
 "follow.news":"Oder öffne <a href=\"{feed}\">ihre Neuigkeiten-Seite</a>: Dort stehen die neuesten Beiträge, und du kannst ab und zu hineinschauen.",
 "follow.which":"Dieser Link sagt nicht, um welche Website es geht. Nutz „Dieser Website folgen“ unten auf den Seiten der Website.",
 "form.contact":"Telefon oder E-Mail",
 "form.dateIf":"Datum, falls du schon eins hast",
 "form.message":"Nachricht",
 "form.name":"Dein Name",
 "form.preferredDay":"Wunschtag (freiwillig)",
 "form.send":"Anfrage senden",
 "form.still":"Du kannst das trotzdem schicken. Es wartet hier und erreicht {who}, sobald die Website wieder online ist.",
 "form.trap":"Dieses Feld leer lassen",
 "gone.h1":"Diese Website wurde entfernt",
 "gone.title":"Entfernt",
 "gone.why":"Sie hat gegen <a href=\"{rules}\">die Regeln</a> von PocketWeb verstoßen und wird deshalb nicht mehr an Gäste weitergegeben.",
 "kept.link":"Was gespeichert wird",
 "kind.0":"Um Rückruf bitten",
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
 "land.c1":"Offen, solange du es bist",
 "land.c1p":"Ist dein Handy aus, sehen Gäste, wann du zuletzt da warst, und die Zeile, die du hinterlassen hast, etwa „Samstag ab 8 Uhr wieder da“. Sie können anklopfen, und du bekommst eine Benachrichtigung.",
 "land.c2":"Deine, ohne Konto",
 "land.c2p":"Keine Anmeldung, kein Passwort. Deine Website gehört zu einem Schlüssel auf deinem Handy, und deine Texte und Fotos bleiben dort.",
 "land.c3":"Sehen, wie gelesen wird",
 "land.c3p":"Sieh Besuche, während sie passieren, folge anderen Websites, schreibt euch gegenseitig ins Gästebuch.",
 "land.c4":"Gemacht für kleine Betriebe",
 "land.c4p":"Knöpfe zum Anrufen und für WhatsApp, Preislisten, Öffnungszeiten, Rückrufbitten und ein kostenloser Eintrag im Verzeichnis deines Orts.",
 "land.came":"Du kommst von einer Website, die mit PocketWeb gemacht ist.",
 "land.cameNamed":"Du kommst von {link}, einer Website, die mit PocketWeb gemacht ist.",
 "land.eyebrow":"Deine Ecke im Internet",
 "land.first":"Sei unter den Ersten.",
 "land.h1":"Eine Website, die <em>in deiner Tasche</em> lebt.",
 "land.how":"So geht’s",
 "land.howH2":"Aussuchen, schreiben, teilen.",
 "land.lead":"Mach in wenigen Minuten eine echte Website auf deinem Handy. Dein Handy stellt sie bereit. Sie ist offen, solange dein Handy an ist, und gehört dir, ohne Konto.",
 "land.maya":"Mayas Garten",
 "land.mayaLine":"Tomaten, Brot und was diese Woche Saison hat.",
 "land.openNow":"Jetzt offen",
 "land.s1":"Aussuchen, wofür sie ist",
 "land.s1p":"Ein Laden, eine Band, ein Lebenslauf, eine Hochzeit, eine Seite für deine Freunde. Du bekommst eine fertige Website zum Loslegen.",
 "land.s2":"Mach sie zu deiner",
 "land.s2p":"Tipp auf einen Text, um ihn zu ändern. Füg Fotos, Preise, Öffnungszeiten, ein Gästebuch hinzu. Kein Code, kein Computer.",
 "land.s3":"Teil den Link",
 "land.s3p":"Deine Website bekommt eine kurze Adresse und einen QR-Code. Man öffnet sie in jedem Browser.",
 "land.testers":"<b>Die App ist gerade bei einer kleinen Gruppe zum Testen.</b> Trag dich in die Liste ein, um sie zu bekommen: zuerst für Android, später für iPhone. Sie ist kostenlos.",
 "land.testing":"Die App ist im Test, und wir lassen nach und nach Leute herein.",
 "land.thanks":"Sobald du die App und deine eigene Website hast, öffne diese Seite noch mal auf deinem Handy und tipp auf <a href=\"{link}\">der Website danken, die sie dir gezeigt hat</a>: Die PocketWeb-Zeile unter ihren Seiten wird eine kleine Zeile, und ihre Website kann am Tag mehr Gäste bedienen, bevor sie pausiert.",
 "land.title":"PocketWeb: eine Website, die auf deinem Handy lebt",
 "land.why":"Was anders ist",
 "land.whyH2":"Sie ist wirklich auf deinem Handy.",
 "lang.name":"Deutsch",
 "near.all":"Alle",
 "near.another":"Anderer Ort",
 "near.country":"Land (zwei Buchstaben, zum Beispiel DE)",
 "near.find":"Betriebe finden",
 "near.lead":"Friseursalons, Bäckereien, Elektro- und Sanitärbetriebe, Gartenpflege, Nachhilfe, Yogakurse, Selbstgemachtes, Chöre und Vereine: kleine Betriebe und Gruppen, deren Website auf ihrem eigenen Handy lebt. Such deinen Ort.",
 "near.lookTown":"Einen Ort suchen",
 "near.more":"Mehr",
 "near.none":"Noch ist niemand eingetragen.",
 "near.noneHere":"Hier ist noch niemand eingetragen.",
 "near.open":"Website öffnen",
 "near.owners":"Betriebe tragen sich in der PocketWeb-App selbst ein und wieder aus. Ein Eintrag wird im Verzeichnis gespeichert, damit man ihn findet.",
 "near.previous":"Vorige Seite",
 "near.tag":"Verzeichnis",
 "near.title":"Betriebe vor Ort",
 "near.town":"Ort",
 "near.towns":"Orte mit den meisten Einträgen",
 "near.unchecked":"Einträge schreiben die Betriebe selbst, sie werden nicht geprüft. Stimmt etwas nicht? Nutz „Missbrauch melden“.",
 "nf.text":"Diese Seite gibt es hier nicht.",
 "nf.address":"Unter dieser Adresse gibt es nichts. Vielleicht wurde der Link abgeschnitten oder vertippt.",
 "nf.home":"Zur Startseite von PocketWeb",
 "nf.title":"Nicht gefunden",
 "no.failed":"Die Anfrage ließ sich nicht senden. Versuch es später noch mal.",
 "no.fill":"Bitte gib deinen Namen, eine Telefonnummer oder E-Mail und eine Nachricht an.",
 "no.long":"Diese Anfrage ist zu lang. Ein Name kann 40 Zeichen haben, Telefon oder E-Mail 80 und die Nachricht 500.",
 "no.notHere":"Diese Website ist nicht hier, deshalb wurde die Anfrage nicht gesendet.",
 "no.thirty":"Diese Website hatte heute schon dreißig Anfragen, mehr nimmt sie an einem Tag nicht an. Versuch es bitte morgen wieder.",
 "no.title":"Nicht gesendet",
 "no.tooMany":"Von deiner Internetverbindung kamen gerade zu viele Anfragen. Versuch es in einer Minute noch mal.",
 "no.unreadable":"Diese Anfrage ließ sich nicht lesen.",
 "noSite.text":"Du machst dir in ein paar Minuten eine auf deinem Handy, und dann kannst du in Gästebücher schreiben, anklopfen und folgen. Die App ist gerade bei einer kleinen Gruppe zum Testen: Trag dich in die Liste ein, um sie zu bekommen.",
 "noSite.title":"Noch keine Website?",
 "noSiteHere.text":"Diesen Namen hat noch keine Website.",
 "noSiteHere.title":"Hier ist keine Website",
 "off.h1":"Diese Website ist vorerst offline",
 "off.title":"Vorerst offline",
 "off.titleNamed":"{name} ist vorerst offline",
 "off.why":"Sie wurde vorübergehend offline genommen. Kommt sie zurück, zeigt diese Adresse wieder die Website.",
 "pitch":"Mach deine eigene",
 "quote":"„{text}“",
 "reason.harassment":"Belästigung",
 "reason.illegal":"Rechtswidrige Inhalte",
 "reason.impersonation":"Gibt sich als jemand anderes aus",
 "reason.other":"Etwas anderes",
 "reason.scam":"Betrug oder Phishing",
 "report.kept":"Wir speichern nur eine verschlüsselte Form deiner Internetadresse, um wiederholte Meldungen zu erkennen.",
 "report.lead":"Sag den Menschen, die PocketWeb betreiben, Bescheid über eine Website, die betrügt, sich als jemand anderes ausgibt, Menschen belästigt oder gegen das Gesetz verstößt. Eine Website, die gegen <a href=\"{rules}\">die Regeln</a> verstößt, kann entfernt werden. Wer die Website betreibt, erfährt nicht, wer sie gemeldet hat.",
 "report.link":"Missbrauch melden",
 "report.note":"Sollten wir noch etwas wissen? (freiwillig)",
 "report.read":"Deine Meldung ist angekommen. Die Menschen, die PocketWeb betreiben, lesen jede Meldung, und eine Website, die gegen die Regeln verstößt, kann entfernt werden.",
 "report.rules":"Die Regeln",
 "report.send":"Meldung senden",
 "report.sent":"Meldung gesendet",
 "report.short":"Melden",
 "report.what":"Was stimmt nicht?",
 "report.which":"Dieser Link sagt nicht, um welche Website es geht. Nutz den Link „Missbrauch melden“ unten auf den Seiten der Website.",
 "rest.h1":"Diese Website macht Pause",
 "rest.title":"Pause",
 "rest.why":"Sie hatte heute viele Gäste. Ein Handy kann an einem Tag nur so viel ausliefern, deshalb ruht die Website bis Mitternacht (UTC) und ist dann wieder da.",
 "sent.day":"Tag: {day}",
 "sent.people":"Personen: {n}",
 "sent.time":"Uhrzeit: {time}",
 "sent.title":"Was du geschickt hast",
 "sent.urgent":"Dringend",
 "shell.description":"PocketWeb: eine echte Website, die auf deinem Handy lebt. In Minuten gemacht, mit einem Link geteilt, offen, solange dein Handy an ist.",
 "shell.findLocal":"Betrieb vor Ort finden",
 "shell.footer":"PocketWeb. Kleine Websites, die auf den Handys von Menschen leben.",
 "shell.howRules":"So funktioniert es, und die Regeln",
 "shell.joinList":"Auf die Liste",
 "shell.leaveList":"Liste verlassen",
 "shell.madeWithRules":"Gemacht mit PocketWeb: so funktioniert es, und die Regeln",
 "shell.main":"Hauptmenü",
 "shell.skip":"Zum Inhalt springen",
 "shell.whoRuns":"Wer es betreibt",
 "sign.button":"Mit der PocketWeb-App eintragen",
 "sign.need":"<b>Für einen Eintrag brauchst du eine eigene PocketWeb-Website.</b> Ohne eine kannst du Folgendes tun:",
 "sign.onlyApp":"Dieser Knopf funktioniert nur auf einem Handy mit der PocketWeb-App. In jedem anderen Browser passiert nichts.",
 "sign.title":"Ins Gästebuch schreiben",
 "sign.what":"Jeder Eintrag in diesem Gästebuch kommt von einer anderen PocketWeb-Website und ist von ihr signiert, mit einem Link zurück. Das hält Spam und erfundene Namen fern: Du siehst immer, wer was geschrieben hat. Jeder Eintrag wird gelesen, bevor er erscheint.",
 "sign.withApp":"Du hast die App und eine damit gemachte Website auf diesem Handy? Der Knopf öffnet die App, und dein Eintrag geht mit dem Namen deiner Website signiert hinaus.",
 "terms.edge":"zehn Minuten",
 "terms.title":"So funktioniert PocketWeb, und die Regeln",
 "thanks.away":"Gerade ist niemand da. Deine Anfrage wartet hier und kommt an, sobald die Website wieder online ist; dann wird sie gelesen, und du bekommst eine Antwort.",
 "thanks.awayNamed":"{name} ist gerade nicht da. Deine Anfrage wartet hier und kommt an, sobald die Website wieder online ist; dann wird sie gelesen, und du bekommst eine Antwort.",
 "thanks.keptThere":"Sobald das Handy sie hat, liegt sie nur noch dort und wird hier gelöscht.",
 "thanks.onItsWay":"Deine Anfrage ist unterwegs zu {who}, und du bekommst eine Antwort.",
 "thanks.title":"Danke",
 "thanks.waits":"Ist das Handy gerade aus, wartet die Anfrage darauf und liegt danach nur noch auf dem Handy.",
 "the.owner":"die Person, der die Website gehört",
 "the.site":"die Website",
 "way.call":"{to} anrufen",
 "way.email":"E-Mail an {to}",
 "with.title":"Mit der PocketWeb-App",
 "without.ask":"Um {who} etwas zu fragen, nutz <a href=\"{form}\">das Anfrageformular auf der Website</a>.",
 "without.bookmark":"Setz ein Lesezeichen auf {link} oder leg es auf deinen Startbildschirm (beides findest du im Menü deines Browsers) und schau ab und zu vorbei.",
 "without.title":"Ohne die App",
 "without.ways":"Oder erreich sie so, wie die Website es anbietet:",
 "wl.again":"<a href=\"/#list\">Zurück und noch mal versuchen</a>.",
 "wl.back":"Zurück zu PocketWeb",
 "wl.badEmail":"Diese E-Mail-Adresse sieht nicht richtig aus",
 "wl.badNumber":"Diese Nummer sieht nicht richtig aus",
 "wl.deleted":"Stand diese E-Mail-Adresse auf der Warteliste, sind sie und ihre Nummer jetzt gelöscht.",
 "wl.deletedAtOnce":"Deine E-Mail und Nummer werden sofort gelöscht.",
 "wl.digits":"Nimm Ziffern, gern mit Ländervorwahl, etwa +49 151 2345678.",
 "wl.email":"E-Mail",
 "wl.emailExample":"du@example.com",
 "wl.first":"Sei früh dabei",
 "wl.join":"Auf die Warteliste",
 "wl.joinedWith":"E-Mail, mit der du dich eingetragen hast",
 "wl.minute":"Versuch es bitte in einer Minute noch mal.",
 "wl.mobile":"Handynummer (freiwillig)",
 "wl.near":"Einen Betrieb in deiner Nähe finden",
 "wl.off":"Du bist von der Liste",
 "wl.on":"Du stehst auf der Liste",
 "wl.oneMessage":"Du bekommst eine einzige Nachricht, sobald ein Platz frei ist, mit dem Weg zur App. Kein Newsletter, und niemand sonst bekommt deine E-Mail oder Nummer. <a href=\"/waitlist/leave\">Liste verlassen</a> geht jederzeit.",
 "wl.optional":"Freiwillig. Lass das Feld leer, wenn du sie lieber nicht angibst.",
 "wl.takeOff":"Nimm mich von der Liste",
 "wl.tooMany":"Zu viele Anfragen",
 "wl.write":"Wir schreiben dir, sobald die App für dein Handy bereit ist.",
 "wl.yourPhone":"Dein Handy",
 // Statuszeilen, während ein Anklopfen wartet (die Abwesenheitsseite).
 "lines":[
"die Funkmasten werden nach dem richtigen abgesucht",
"am falschen Kontinent angeklopft, wir drehen um",
"ein Leuchtturm wird nach dem Weg gefragt",
"das Klopfen zieht seine Reiseschuhe an",
"dem Klang einer fernen Türklingel nach",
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
"ganz leise geklopft, falls jemand ruht",
"das Klopfen steigt einen hohen Hügel hinauf",
"eine Brieftaube wurde gefragt, sie hatte keine Zeit",
"die Klingel ist gefunden, sie wird geputzt",
"das Klopfen nimmt die Abkürzung durch den Park",
"ein Fährmann bringt das Klopfen ans andere Ufer",
"die Hausnummern werden mit der Taschenlampe gelesen",
"das Klopfen hört sich nach dem richtigen Fenster um",
"noch ein Funkloch, gleich ist es vorbei",
"das Klopfen hat einen Umweg über die Sterne genommen",
"fast da, nur noch eine Treppe"
],
 "terms.body":termsDe
};
