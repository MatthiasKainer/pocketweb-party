/* The starter sites of kits.js in German, for a site made in German (the app's language when the site is made). Same ids, kinds,
   slugs and stable values (button kinds, request kinds such as "Ask for a visit", day keys such as "Monday"); only the words differ.
   A third language is one more file like this one (kits.<lang>.js), loaded before kits.js (index.html) and listed in mobile-core kit_rows.rs
   (KIT_FILES). kits.js joins them in: PocketKitsByLang, PocketKitWords, PocketCafeMenu and the PocketStock lists. */
(function(root){var K=(root.PocketKitsLang=root.PocketKitsLang||{}).de={};(function(g){g.PocketKits=[
{"id":"influencer","label":"Influencer oder Creator","hint":"Links, Beiträge, Über mich","ic":"✦","theme":"neon","layout":"poster","tagline":"Alles von mir an einem Ort.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Hier findest du mich überall, wo ich poste.","sections":[
   {"title":"Hier findest du mich","text":"Tipp auf einen Link, um mir zu folgen.","kind":"links","rows":[["","https://www.instagram.com/deinname"],["","https://www.tiktok.com/@deinname"],["","https://www.youtube.com/@deinname"]]},
   {"title":"Neueste Beiträge","text":"Die neuesten Einträge ansehen.","kind":"collection"}]},
  {"slug":"about","title":"Über mich","heading":"Über mich","intro":"Ein bisschen über mich.","sections":[
   {"title":"Hallo","text":"Schreib ein paar Zeilen darüber, wer du bist und was du am liebsten machst.","kind":"text"}]}]},
{"id":"musician","label":"Musik oder Band","hint":"Anhören, Konzerte, Buchung","ic":"♪","theme":"night","layout":"showcase","tagline":"Neue Musik und Konzerttermine.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Hör rein und komm zu einem Konzert.","sections":[
   {"title":"Hallo","text":"Beschreib deine Musik in einer Zeile, in deinen eigenen Worten.","kind":"text"},
   {"title":"Anhören","text":"Such dir aus, wo du am liebsten hörst.","kind":"links","rows":[["","https://open.spotify.com/artist/deinname"],["","https://deinname.bandcamp.com"],["","https://www.youtube.com/@deinname"]]}]},
  {"slug":"gigs","title":"Konzerte","heading":"Nächste Konzerte","intro":"Hier spielen wir live.","sections":[
   {"title":"Nächste Konzerte","text":"Beispieltermine: Ersetz sie durch deine.","kind":"dates","rows":[["2027-06-12","","Dein erstes Konzert","Name des Ortes, Stadt",""],["2027-07-03","","Dein zweites Konzert","Anderer Ort, Stadt",""]]}]},
  {"slug":"photos","title":"Fotos","heading":"Fotos","intro":"Bilder von der Bühne.","sections":[
   {"title":"Fotos","text":"Füg deine Fotos hier mit dem Foto-Knopf dieses Abschnitts hinzu.","kind":"text"}]},
  {"slug":"book","title":"Buchen","heading":"Uns buchen","intro":"Sollen wir bei deiner Feier spielen?","sections":[
   {"title":"Buchungen","text":"Schreib, zu welchen Anlässen ihr spielt und wie weit ihr fahrt.","kind":"text"},
   {"title":"Uns buchen","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Book us"]]}]}]},
{"id":"restaurant","label":"Restaurant oder Café","hint":"Speisekarte, Öffnungszeiten, Tisch reservieren","ic":"☕","theme":"warm","layout":"brochure","tagline":"Gutes Essen und ein herzliches Willkommen.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Komm vorbei und iss mit uns.","sections":[
   {"title":"Willkommen","text":"Schreib ein paar Worte über euer Essen und euer Lokal.","kind":"text"},
   {"title":"Öffnungszeiten","text":"Schreib hier deine Ruhetage hin oder entferne diese Zeile.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]},
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer, Adresse und E-Mail.","kind":"buttons","rows":[["call","+00 000 000000","Ruf uns an"],["find","Deine Straße 1, Dein Ort","So findest du uns"],["email","du@example.com","Schreib uns"]]}]},
  {"slug":"menu","title":"Speisekarte","heading":"Speisekarte","intro":"Was wir kochen.","sections":[
   {"title":"Speisekarte","text":"Beispielgerichte: Ersetz sie durch deine.","kind":"prices","rows":[["Vorspeisen","",""],["Tagessuppe","mit Brot","6 €"],["Beilagensalat","","5 €"],["Hauptgerichte","",""],["Dein erstes Gericht","kurze Beschreibung","14 €"],["Dein zweites Gericht","","16 €"],["Nachspeisen","",""],["Deine Nachspeise","","6 €"],["Getränke","",""],["Kaffee","","3 €"]]}]},
  {"slug":"reserve","title":"Reservieren","heading":"Tisch reservieren","intro":"Sag uns, wann du kommen möchtest.","sections":[
   {"title":"Tisch reservieren","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Reserve a table"]]}]}]},
{"id":"salon","label":"Friseur oder Kosmetik","hint":"Preise, Öffnungszeiten, Termine","ic":"✂","theme":"lavender","layout":"brochure","tagline":"Haare und Kosmetik in deiner Nähe.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Schreib eine Zeile, die sagt, was du anbietest.","sections":[
   {"title":"Willkommen","text":"Schreib ein paar Worte darüber, was du machst und wie du arbeitest.","kind":"text"},
   {"title":"Öffnungszeiten","text":"Schreib hier deine Ruhetage hin oder entferne diese Zeile.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]},
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer und Adresse.","kind":"buttons","rows":[["call","+00 000 000000","Anrufen und Termin machen"],["whatsapp","+00 000 000000","Nachricht über WhatsApp"],["find","Deine Straße 1, Dein Ort","So findest du uns"]]}]},
  {"slug":"prices","title":"Preise","heading":"Preise","intro":"Was ein Besuch kostet.","sections":[
   {"title":"Preise","text":"Beispielpreise: Ersetz sie durch deine.","kind":"prices","rows":[["Haare","",""],["Schneiden und Föhnen","dein Hinweis","00 €"],["Farbe","ab","00 €"],["Kosmetik","",""],["Deine Behandlung","","00 €"]]}]},
  {"slug":"book","title":"Termin","heading":"Termin vereinbaren","intro":"Hinterlass deine Nummer und schreib, was du möchtest.","sections":[
   {"title":"Termin anfragen","text":"Schreib, wann du antwortest, zum Beispiel: am selben Tag.","kind":"callback","rows":[["Ask for an appointment"]]}]}]},
{"id":"trade","label":"Handwerk und Dienste vor Ort","hint":"Anrufknopf, Leistungen, Preise, Besuche","ic":"⚒","theme":"ocean","layout":"brochure","tagline":"Schreib, was du machst und wo, zum Beispiel: Sanitär und Heizung in Karlsruhe.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Schreib, welche Aufträge du annimmst, zum Beispiel: Reparaturen, Neuinstallationen, Notdienst.","sections":[
   {"title":"Ruf mich an","text":"Ersetz diese Nummer durch deine.","kind":"buttons","rows":[["call","+00 000 000000",""]]},
   {"title":"Wo ich arbeite","text":"Schreib, in welche Orte und Gegenden du kommst.","kind":"text"},
   {"title":"Öffnungszeiten","text":"Schreib, wann man anrufen kann und ob du Notfälle annimmst.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]}]},
  {"slug":"prices","title":"Preise","heading":"Leistungen und Preise","intro":"Schreib, wie du abrechnest, zum Beispiel: Kostenvoranschlag gratis.","sections":[
   {"title":"Leistungen und Preise","text":"Beispielpreise: Ersetz sie durch deine.","kind":"prices","rows":[["Anfahrt","erste Stunde","00 €"],["Dein erster Auftrag","ab","00 €"],["Dein zweiter Auftrag","ab","00 €"]]}]},
  {"slug":"visit","title":"Besuch anfragen","heading":"Besuch anfragen","intro":"Sag, was zu tun ist und welcher Tag dir passt.","sections":[
   {"title":"Besuch anfragen","text":"Schreib, wann du antwortest, zum Beispiel: am selben Tag.","kind":"callback","rows":[["Ask for a visit"]]}]}]},
{"id":"artist","label":"Kunst oder Portfolio","hint":"Galerie, über mich, Auftragsarbeiten","ic":"✎","theme":"ink","layout":"magazine","tagline":"Handgemachte Kunst.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Neue Arbeiten.","sections":[
   {"title":"Hallo","text":"Schreib ein paar Worte über deine Kunst und was dich beschäftigt.","kind":"text"}]},
  {"slug":"gallery","title":"Galerie","heading":"Galerie","intro":"Meine Arbeiten.","sections":[
   {"title":"Galerie","text":"Füg deine Bilder hier mit dem Foto-Knopf dieses Abschnitts hinzu.","kind":"text"}]},
  {"slug":"about","title":"Über mich","heading":"Über mich","intro":"Der Mensch hinter den Arbeiten.","sections":[
   {"title":"Über mich","text":"Erzähl, wo und womit du arbeitest und was dich inspiriert.","kind":"text"}]},
  {"slug":"commissions","title":"Aufträge","heading":"Auftragsarbeiten","intro":"Ein Stück nur für dich.","sections":[
   {"title":"Preise für Auftragsarbeiten","text":"Beispielpreise: Ersetz sie durch deine.","kind":"prices","rows":[["Kleine Zeichnung","A5, ein Motiv","60 €"],["Porträt","A3","150 €"],["Großes Bild","Frag mich","ab 300 €"]]},
   {"title":"Auftragsarbeit anfragen","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Ask about a commission"]]}]}]},
{"id":"photographer","label":"Fotografie","hint":"Galerie, Pakete, Anfrage","ic":"◉","theme":"graphite","layout":"catalog","tagline":"Fotos, die deine Geschichte erzählen.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Porträts, Feiern und Orte.","sections":[
   {"title":"Hallo","text":"Schreib ein paar Worte darüber, wie du arbeitest und was du fotografierst.","kind":"text"}]},
  {"slug":"portfolio","title":"Portfolio","heading":"Portfolio","intro":"Neue Arbeiten.","sections":[
   {"title":"Portfolio","text":"Füg deine besten Fotos hier mit dem Foto-Knopf dieses Abschnitts hinzu.","kind":"text"}]},
  {"slug":"packages","title":"Pakete","heading":"Pakete","intro":"Was du buchen kannst.","sections":[
   {"title":"Pakete","text":"Beispielpakete: Ersetz sie durch deine.","kind":"prices","rows":[["Kurzes Shooting","30 Minuten, 10 Fotos","90 €"],["Ganzes Shooting","2 Stunden, 40 Fotos","240 €"],["Feier","pro Stunde","120 €"]]}]},
  {"slug":"clients","title":"Kundenstimmen","heading":"Kundenstimmen","intro":"Was andere sagen.","sections":[
   {"title":"Kundenstimmen","text":"Beispiele: Ersetz sie durch echte Stimmen und frag vorher um Erlaubnis.","kind":"quotes","rows":[["Hier steht deine erste Kundenstimme.","Vorname"],["Hier steht deine zweite Kundenstimme.","Anderer Name"]]}]},
  {"slug":"contact","title":"Kontakt","heading":"Kontakt","intro":"Lass uns über dein Shooting reden.","sections":[
   {"title":"Anfrage senden","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Send an enquiry"]]}]}]},
{"id":"freelancer","label":"Freiberuflich oder Beratung","hint":"Leistungen, Kundenstimmen, Fragen","ic":"✔","theme":"minimal","layout":"editorial","tagline":"Ich bringe dein Vorhaben voran.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"So kann ich dir helfen.","sections":[
   {"title":"Hallo","text":"Sag in ein, zwei Sätzen, was du machst und für wen.","kind":"text"},
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer und E-Mail.","kind":"buttons","rows":[["email","du@example.com","Schreib mir"],["call","+00 000 000000","Ruf mich an"]]}]},
  {"slug":"services","title":"Leistungen","heading":"Leistungen","intro":"Was ich anbiete.","sections":[
   {"title":"Deine erste Leistung","text":"Beschreib sie in einem Satz.","kind":"text"},
   {"title":"Deine zweite Leistung","text":"Beschreib sie in einem Satz.","kind":"text"},
   {"title":"Deine dritte Leistung","text":"Beschreib sie in einem Satz.","kind":"text"}]},
  {"slug":"clients","title":"Kundenstimmen","heading":"Kundenstimmen","intro":"Was andere sagen.","sections":[
   {"title":"Kundenstimmen","text":"Beispiele: Ersetz sie durch echte Stimmen und frag vorher um Erlaubnis.","kind":"quotes","rows":[["Hier steht deine erste Kundenstimme.","Name, Firma"],["Hier steht deine zweite Kundenstimme.","Name, Firma"]]}]},
  {"slug":"questions","title":"Fragen","heading":"Fragen und Antworten","intro":"Gut zu wissen.","sections":[
   {"title":"Fragen und Antworten","text":"Ersetz sie durch die Fragen, die du am häufigsten hörst.","kind":"questions","rows":[["Wie fangen wir an?","Schreib, wie ein erstes Gespräch abläuft."],["Was kostet es?","Schreib, wie du deine Arbeit berechnest."]]}]},
  {"slug":"contact","title":"Kontakt","heading":"Kontakt","intro":"Ich rufe dich gern zurück.","sections":[
   {"title":"Rückruf anfragen","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Ask for a call back"]]}]}]},
{"id":"tutor","label":"Nachhilfe oder Unterricht","hint":"Fächer, Stundenplan, Anfrage","ic":"✐","theme":"sage","layout":"catalog","tagline":"Unterricht, der weiterhilft.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Verständlich erklärt.","sections":[
   {"title":"Hallo","text":"Schreib, wen du unterrichtest und wie deine Stunden ablaufen.","kind":"text"}]},
  {"slug":"subjects","title":"Fächer","heading":"Fächer und Preise","intro":"Was ich unterrichte.","sections":[
   {"title":"Fächer und Preise","text":"Beispielfächer: Ersetz sie durch deine.","kind":"prices","rows":[["Dein erstes Fach","pro Stunde","35 €"],["Dein zweites Fach","pro Stunde","40 €"],["Prüfungsvorbereitung","pro Stunde","45 €"]]}]},
  {"slug":"timetable","title":"Stundenplan","heading":"Wochenplan","intro":"Wann ich unterrichte.","sections":[
   {"title":"Wochenplan","text":"Beispielzeiten: Ersetz sie durch deine.","kind":"timetable","rows":[["Monday","16:00","17:00","Dein erstes Fach"],["Wednesday","17:00","18:00","Dein zweites Fach"],["Saturday","10:00","12:00","Prüfungsvorbereitung"]]}]},
  {"slug":"parents","title":"Eltern","heading":"Was Eltern sagen","intro":"Was andere sagen.","sections":[
   {"title":"Was Eltern sagen","text":"Beispiele: Ersetz sie durch echte Stimmen und frag vorher um Erlaubnis.","kind":"quotes","rows":[["Hier steht dein erstes Zitat.","Ein Elternteil"],["Hier steht dein zweites Zitat.","Ein anderes Elternteil"]]}]},
  {"slug":"contact","title":"Kontakt","heading":"Kontakt","intro":"Eine Stunde anfragen.","sections":[
   {"title":"Anfrage senden","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Send an enquiry"]]}]}]},
{"id":"fitness","label":"Fitness, Coaching oder Yoga","hint":"Kurse, Preise, Fragen","ic":"☀","theme":"neon","layout":"poster","tagline":"Beweg dich und fühl dich gut.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Mach bei einem Kurs mit.","sections":[
   {"title":"Hallo","text":"Schreib, für wen deine Kurse sind und was einen erwartet.","kind":"text"},
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer und E-Mail.","kind":"buttons","rows":[["whatsapp","+00 000 000000","Schreib mir über WhatsApp"],["email","du@example.com","Schreib mir"]]}]},
  {"slug":"classes","title":"Kurse","heading":"Kursplan","intro":"Jede Woche.","sections":[
   {"title":"Kursplan","text":"Beispielkurse: Ersetz sie durch deine.","kind":"timetable","rows":[["Monday","18:00","19:00","Dein erster Kurs"],["Wednesday","07:30","08:30","Dein zweiter Kurs"],["Saturday","09:00","10:00","Dein dritter Kurs"]]}]},
  {"slug":"prices","title":"Preise","heading":"Preise","intro":"Was es kostet.","sections":[
   {"title":"Preise","text":"Beispielpreise: Ersetz sie durch deine.","kind":"prices","rows":[["Einzelstunde","","12 €"],["10er-Karte","3 Monate gültig","100 €"],["Monatlich","alle Kurse","60 €"]]}]},
  {"slug":"questions","title":"Fragen","heading":"Fragen und Antworten","intro":"Gut zu wissen.","sections":[
   {"title":"Fragen und Antworten","text":"Ersetz sie durch die Fragen, die du am häufigsten hörst.","kind":"questions","rows":[["Brauche ich Erfahrung?","Schreib, wer mitmachen kann."],["Was soll ich mitbringen?","Schreib, was man mitbringen soll."]]}]}]},
{"id":"event","label":"Feier, Hochzeit oder Party","hint":"Datum, Ablauf, Zu- oder Absage","ic":"♥","theme":"rose","layout":"poster","tagline":"Feier mit uns einen unvergesslichen Tag.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Wir freuen uns sehr auf dich.","sections":[
   {"title":"Datum und Ort","text":"Ersetz das durch deine eigenen Angaben.","kind":"dates","rows":[["2027-06-19","","Deine Feier","Name des Ortes, Stadt",""]]},
   {"title":"Willkommen","text":"Begrüß deine Gäste mit ein paar herzlichen Worten.","kind":"text"}]},
  {"slug":"schedule","title":"Ablauf","heading":"Der Tag","intro":"Was wann passiert.","sections":[
   {"title":"Der Tag","text":"Beispielzeiten: Ersetz sie durch deine.","kind":"timeline","rows":[["14:00","Empfang","Name des Ortes"],["15:00","Dein erster Programmpunkt","Garten"],["18:00","Essen","Großer Saal"],["21:00","Party","Großer Saal"]]}]},
  {"slug":"questions","title":"Fragen","heading":"Fragen und Antworten","intro":"Gut zu wissen.","sections":[
   {"title":"Fragen und Antworten","text":"Ersetz sie durch das, was Gäste fragen.","kind":"questions","rows":[["Wo kann ich parken?","Schreib, wo Gäste parken können."],["Was soll ich anziehen?","Schreib die Kleiderordnung."]]}]},
  {"slug":"rsvp","title":"Zu- oder Absage","heading":"Zu- oder Absage","intro":"Sag uns, ob du kommst.","sections":[
   {"title":"Zu- oder Absage","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["RSVP"]]}]}]},
{"id":"club","label":"Verein, Gruppe oder Mannschaft","hint":"Treffen, Termine, mitmachen","ic":"⚑","theme":"forest","layout":"editorial","tagline":"Komm und mach mit.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Alle sind willkommen.","sections":[
   {"title":"Hallo","text":"Schreib, was eure Gruppe macht und für wen sie ist.","kind":"text"},
   {"title":"Wann wir uns treffen","text":"Beispielzeiten: Ersetz sie durch deine.","kind":"timetable","rows":[["Tuesday","19:00","21:00","Euer regelmäßiges Treffen"]]}]},
  {"slug":"dates","title":"Termine","heading":"Nächste Termine","intro":"Was ansteht.","sections":[
   {"title":"Nächste Termine","text":"Beispieltermine: Ersetz sie durch deine.","kind":"dates","rows":[["2027-05-08","","Euer erster Termin","Treffpunkt",""],["2027-06-14","","Euer zweiter Termin","Treffpunkt",""]]}]},
  {"slug":"join","title":"Mitmachen","heading":"So machst du mit","intro":"Komm einfach vorbei.","sections":[
   {"title":"So machst du mit","text":"Schreib, wie man Mitglied wird und was es kostet.","kind":"text"},
   {"title":"Mitmachen","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Join us"]]}]},
  {"slug":"contact","title":"Kontakt","heading":"Kontakt","intro":"Meld dich.","sections":[
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer und E-Mail.","kind":"buttons","rows":[["email","du@example.com","Schreib mir"],["call","+00 000 000000","Ruf mich an"]]}]}]},
{"id":"cv","label":"Lebenslauf oder Profil","hint":"Erfahrung, Fähigkeiten, Links","ic":"☰","theme":"ink","layout":"sidebar","tagline":"Was ich mache und wie ich dazu kam.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Ein kurzes Hallo.","sections":[
   {"title":"Hallo","text":"Schreib zwei, drei Sätze darüber, wer du bist und was du machst.","kind":"text"},
   {"title":"Hier findest du mich","text":"Hier siehst du mehr von mir.","kind":"links","rows":[["","https://www.linkedin.com/in/deinname"],["","https://github.com/deinname"]]}]},
  {"slug":"experience","title":"Werdegang","heading":"Berufserfahrung und Ausbildung","intro":"Meine Stationen.","sections":[
   {"title":"Berufserfahrung","text":"Beispieleinträge: Ersetz sie durch deine.","kind":"timeline","rows":[["2022–heute","Deine jetzige Stelle","Firma, Ort"],["2019–2022","Deine frühere Stelle","Firma, Ort"]]},
   {"title":"Ausbildung","text":"Beispieleinträge: Ersetz sie durch deine.","kind":"timeline","rows":[["2015–2019","Dein Abschluss","Schule, Ort"]]}]},
  {"slug":"skills","title":"Fähigkeiten","heading":"Fähigkeiten","intro":"Was ich gut kann.","sections":[
   {"title":"Fähigkeiten","text":"Deine erste Fähigkeit, deine zweite Fähigkeit, deine dritte Fähigkeit.","kind":"text"}]},
  {"slug":"contact","title":"Kontakt","heading":"Kontakt","intro":"Lass uns reden.","sections":[
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer und E-Mail.","kind":"buttons","rows":[["email","du@example.com","Schreib mir"],["call","+00 000 000000","Ruf mich an"]]}]}]},
{"id":"personal","label":"Persönliche Seite oder Hobby","hint":"Über mich, Fotos, Beiträge","ic":"☺","theme":"sage","layout":"editorial","tagline":"Schreib eine Zeile über dich oder dein Hobby.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Begrüß deine Gäste mit einer kurzen Zeile.","sections":[
   {"title":"Hallo","text":"Schreib ein paar Zeilen über dich oder das, was du am liebsten machst.","kind":"text"}]},
  {"slug":"posts","title":"Beiträge","heading":"Beiträge","intro":"Fotos und Notizen, direkt von meinem Handy.","sections":[
   {"title":"Neueste","text":"Das Neueste zuerst.","kind":"collection"}]},
  {"slug":"photos","title":"Fotos","heading":"Fotos","intro":"Bilder, die ich mag.","sections":[
   {"title":"Fotos","text":"Füg deine Fotos hier mit dem Foto-Knopf dieses Abschnitts hinzu.","kind":"text"}]},
  {"slug":"about","title":"Über mich","heading":"Über mich","intro":"Ein bisschen mehr über mich.","sections":[
   {"title":"Über mich","text":"Schreib, was du machst, was du magst und wie man dich erreicht.","kind":"text"}]}]},
{"id":"maker","label":"Handgemachtes oder kleiner Laden","hint":"Produkte, Bestellen, Märkte","ic":"❖","theme":"sand","layout":"catalog","tagline":"Mit Sorgfalt gemacht.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Von Hand, Stück für Stück.","sections":[
   {"title":"Hallo","text":"Schreib ein paar Worte darüber, was du machst und wie.","kind":"text"}]},
  {"slug":"products","title":"Produkte","heading":"Produkte","intro":"Was ich mache.","sections":[
   {"title":"Produkte","text":"Beispielprodukte: Ersetz sie durch deine.","kind":"prices","rows":[["Dein erstes Produkt","kurze Beschreibung","20 €"],["Dein zweites Produkt","","35 €"],["Geschenkset","","55 €"]]}]},
  {"slug":"order","title":"Bestellen","heading":"So bestellst du","intro":"Dir gefällt etwas? Schreib mir.","sections":[
   {"title":"So bestellst du","text":"Schreib, wie man bestellt, wie lange es dauert und wie du verschickst.","kind":"text"},
   {"title":"Bestellen","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Order"]]}]},
  {"slug":"find","title":"So findest du uns","heading":"Wo du uns findest","intro":"Märkte und Öffnungszeiten.","sections":[
   {"title":"Märkte","text":"Beispieltermine: Ersetz sie durch deine.","kind":"dates","rows":[["2027-05-15","","Dein erster Markt","Marktplatz, Ort",""],["2027-06-12","","Dein zweiter Markt","Anderer Markt, Ort",""]]},
   {"title":"Öffnungszeiten","text":"Schreib hier deine Ruhetage hin oder entferne diese Zeile.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]}]}]},
{"id":"podcast","label":"Podcast oder Newsletter","hint":"Anhören, Folgen, über uns","ic":"◎","theme":"lagoon","layout":"magazine","tagline":"Schreib, wie oft eine neue Folge erscheint.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Anhören oder abonnieren.","sections":[
   {"title":"Anhören oder abonnieren","text":"Such dir aus, wo du hörst.","kind":"links","rows":[["","https://podcasts.apple.com/podcast/deinesendung"],["","https://open.spotify.com/show/deinesendung"],["","https://deinesendung.substack.com"]]},
   {"title":"Folgen","text":"Die neuesten Einträge ansehen.","kind":"collection"}]},
  {"slug":"about","title":"Über uns","heading":"Über uns","intro":"Worum es in der Sendung geht.","sections":[
   {"title":"Über die Sendung","text":"Schreib, worum es in der Sendung geht und wer sie macht.","kind":"text"}]},
  {"slug":"contact","title":"Kontakt","heading":"Kontakt","intro":"Sag Hallo.","sections":[
   {"title":"Kontakt","text":"Ersetz diese Knöpfe durch deine eigene Nummer und E-Mail.","kind":"buttons","rows":[["email","du@example.com","Schreib mir"],["call","+00 000 000000","Ruf mich an"]]}]}]},
{"id":"holiday","label":"Ferienwohnung oder Zimmer","hint":"Fotos, Preise, Anfrage","ic":"⌂","theme":"ocean","layout":"brochure","tagline":"Hier lässt es sich aushalten.","pages":[
  {"slug":"home","title":"Start","heading":"Start","intro":"Schön, dass du da bist.","sections":[
   {"title":"Willkommen","text":"Schreib ein paar Worte über die Unterkunft und ihre Lage.","kind":"text"},
   {"title":"Was dazugehört","text":"Bettwäsche, Handtücher, Küche, WLAN: Schreib, was Gäste bekommen.","kind":"text"}]},
  {"slug":"photos","title":"Fotos","heading":"Fotos","intro":"Schau dich um.","sections":[
   {"title":"Fotos","text":"Füg deine Fotos hier mit dem Foto-Knopf dieses Abschnitts hinzu.","kind":"text"}]},
  {"slug":"prices","title":"Preise","heading":"Preise","intro":"Je nach Saison.","sections":[
   {"title":"Preise nach Saison","text":"Beispielpreise: Ersetz sie durch deine.","kind":"prices","rows":[["Nebensaison","pro Nacht","70 €"],["Hauptsaison","pro Nacht","110 €"],["Endreinigung","einmalig","40 €"]]}]},
  {"slug":"questions","title":"Fragen","heading":"Fragen und Antworten","intro":"Gut zu wissen.","sections":[
   {"title":"Fragen und Antworten","text":"Ersetz sie durch das, was Gäste fragen.","kind":"questions","rows":[["Wann kann ich anreisen?","Schreib die Zeiten für Anreise und Abreise."],["Sind Haustiere willkommen?","Schreib deine Regeln."]]}]},
  {"slug":"enquiry","title":"Anfrage","heading":"Termine anfragen","intro":"Sag uns, wann du kommen möchtest.","sections":[
   {"title":"Anfrage senden","text":"Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","kind":"callback","rows":[["Send an enquiry"]]}]}]}
];
/* The words and rows the app and the engine put there in German for the owner to replace (kits.js explains these lists). The
   engine's own placeholders (mobile-core/i18n/de.json) are here too, so a German site never shows them to visitors. An example that is reworded
   stays in the list with its earlier words: sites made with them must not show them either. */
g.PocketStockTexts=[
 "Freundliche Worte.","Beispielworte: Ersetz sie durch echte, und frag vorher.","Schreib die Ruhetage hin, oder entferne diese Zeile.","Gutes Essen, herzlich willkommen.","Haare und Kosmetik bei dir vor Ort.","Schreib dein Handwerk und wo du arbeitest, zum Beispiel: Installateur in Karlsruhe.","Hinterlass deine Nummer und sag, was du möchtest.","Schreib die Orte und Gegenden, in die du kommst.","Lass dir etwas machen.","Kunst von Hand gemacht.","Schreib ein paar Worte über deine Kunst und worum es darin geht.","Erzähl, wo du arbeitest, womit und was dich anregt.","Klare Hilfe für dein Vorhaben.","Um einen Anruf bitten.","Unterricht, der hilft.","Lernen, verständlich gemacht.","Gut bewegen, gut fühlen.","Feier mit uns einen Tag zum Erinnern.","Schreib eine herzliche Zeile für deine Gäste.","Schreib, wie jemand Neues dazukommt und was es kostet.","Meine Arbeit und mein Weg.","Wo ich schon war.","Wo man mehr von mir sieht.","Frag nach dem, was dir gefällt.","Schreib, wie das Bestellen geht, wie lange es dauert und wie du verschickst.","Ein Ort zum Bleiben.","Komm und bleib.","Schreib ein paar Worte über die Unterkunft und wo sie liegt.","Nach Saison.","Schreib eine Zeile über deinen Klang, in deinen eigenen Worten.","Wo ihr uns auf der Bühne seht.","Schreib, auf welchen Anlässen ihr spielt und wie weit ihr fahrt.","Schreib ein paar Worte über euer Essen und euren Ort.","Schreib deinen Gästen ein kurzes Hallo.","Alles, was ich mache, an einem Ort.","Hinterlass deine Nummer und schreib, worum es geht.","Dann kannst du vorbeikommen.","Das werde ich am häufigsten gefragt.","Das sagen Menschen, mit denen ich gearbeitet habe.","Meine Stationen bisher.",
 "Beispielzahlen: Ersetz sie durch deine eigenen.","Marken und Teams, sagt Hallo.","Erzähl Marken, was du machst und wer zuschaut. Zwei kurze Sätze reichen.","Schreib, wann du antwortest, zum Beispiel: innerhalb eines Tages.","Schreib ein paar Worte über deinen Salon und die Menschen, die dort arbeiten.","Schreib, wann du zurückrufst, zum Beispiel: am selben Tag.","Schreib hier eine Einleitung.","Tipp hier, um Inhalt hinzuzufügen.","Tipp hier, um zu schreiben.","Tipp, um zu schreiben.","Beschreib diese Seite hier.","Tipp hier, um darüber zu schreiben.","Schreib hier deine E-Mail-Adresse hin, zum Beispiel du@example.com.",
 "Tipp auf einen Knopf, um Kontakt aufzunehmen.","Wann du vorbeikommen kannst.","Was es kostet.","Hinterlass deine Nummer und sag, worum es geht.","Tipp auf einen Link, um mir zu folgen.","Ein paar Zahlen über mich.","Termine zum Vormerken.",
 "Freundliche Worte von Menschen, mit denen ich gearbeitet habe.","Was die Leute am häufigsten fragen.","Wo ich war und was ich gemacht habe.","Jede Woche, zu diesen Zeiten.",
 "Fotos von diesem Handy.","Foto von diesem Handy.","Video von diesem Handy.","Fotos und Notizen, direkt von meinem Handy.","Das Neueste zuerst.","Eine Zeile unter dem Namen: was du machst und wo."];
g.PocketStockTitles=["Neuer Abschnitt","Erster Abschnitt"];
g.PocketStockRows=[["numbers",["10.000","Follower"]],["numbers",["120","Beiträge"]],["numbers",["3","Jahre dabei"]],["prices",["Frühstück","",""]],["prices",["Dein Frühstück","kurze Beschreibung","9 €"]],["prices",["Kuchen","",""]],["prices",["Dein Kuchen","pro Stück","4 €"]],["prices",["Tee","","3 €"]]];
/* What a café gets on its menu page instead of a restaurant's (app.js kitPlan; the rows above mark them as examples). */
g.PocketCafeMenu=[["Frühstück","",""],["Dein Frühstück","kurze Beschreibung","9 €"],["Kuchen","",""],["Dein Kuchen","pro Stück","4 €"],["Getränke","",""],["Kaffee","","3 €"],["Tee","","3 €"]];
})(K);})(typeof globalThis!=='undefined'?globalThis:this);
