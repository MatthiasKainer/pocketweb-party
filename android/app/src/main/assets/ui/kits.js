/* Starter sites, one per kind of person. Shared by the phone and the engine tests: edit here. */
(function(g){g.PocketKits=[
{"id":"influencer","label":"Influencer or creator","hint":"Links, posts, about me","ic":"✦","theme":"neon","layout":"poster","tagline":"Everything I make, in one place.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Find me wherever I post.","sections":[
   {"title":"Find me online","text":"Tap a link to follow me.","kind":"links","rows":[["","https://www.instagram.com/yourname"],["","https://www.tiktok.com/@yourname"],["","https://www.youtube.com/@yourname"]]},
   {"title":"Latest posts","text":"Browse the latest entries.","kind":"collection"}]},
  {"slug":"about","title":"About","heading":"About me","intro":"A little about me.","sections":[
   {"title":"Hello","text":"Write a few lines about who you are and what you love making.","kind":"text"}]}]},
{"id":"musician","label":"Musician or band","hint":"Listen, gigs, booking","ic":"♪","theme":"night","layout":"showcase","tagline":"New music and live dates.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Listen, then come to a show.","sections":[
   {"title":"Hello","text":"Write a line about your sound, in your own words.","kind":"text"},
   {"title":"Listen","text":"Pick your favourite place to listen.","kind":"links","rows":[["","https://open.spotify.com/artist/yourname"],["","https://yourname.bandcamp.com"],["","https://www.youtube.com/@yourname"]]}]},
  {"slug":"gigs","title":"Gigs","heading":"Upcoming gigs","intro":"Where to find us on stage.","sections":[
   {"title":"Upcoming gigs","text":"Example dates: replace them with yours.","kind":"dates","rows":[["2027-06-12","","Your first gig","Venue name, Town",""],["2027-07-03","","Your second gig","Another venue, Town",""]]}]},
  {"slug":"photos","title":"Photos","heading":"Photos","intro":"Pictures from the stage.","sections":[
   {"title":"Photos","text":"Add your photos here with this section's photo button.","kind":"text"}]},
  {"slug":"book","title":"Book us","heading":"Book us","intro":"Want us at your event?","sections":[
   {"title":"Bookings","text":"Say what kind of events you play and how far you travel.","kind":"text"},
   {"title":"Book us","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Book us"]]}]}]},
{"id":"restaurant","label":"Restaurant or café","hint":"Menu, hours, reserve a table","ic":"☕","theme":"warm","layout":"brochure","tagline":"Good food, warm welcome.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Come and eat with us.","sections":[
   {"title":"Welcome","text":"Write a few words about your food and your place.","kind":"text"},
   {"title":"Opening hours","text":"Write the days you are closed, or remove this line.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]},
   {"title":"Get in touch","text":"Replace these buttons with your own number, address and email.","kind":"buttons","rows":[["call","+00 000 000000","Call us"],["find","Your street 1, Your town","Find us"],["email","you@example.com","Email us"]]}]},
  {"slug":"menu","title":"Menu","heading":"Menu","intro":"What we cook.","sections":[
   {"title":"Menu","text":"Example dishes: replace them with yours.","kind":"prices","rows":[["Starters","",""],["Soup of the day","with bread","€6"],["Side salad","","€5"],["Mains","",""],["Your first dish","short description","€14"],["Your second dish","","€16"],["Desserts","",""],["Your dessert","","€6"],["Drinks","",""],["Coffee","","€3"]]}]},
  {"slug":"reserve","title":"Reserve","heading":"Reserve a table","intro":"Tell us when you would like to come.","sections":[
   {"title":"Reserve a table","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Reserve a table"]]}]}]},
{"id":"salon","label":"Salon, hair or beauty","hint":"Prices, hours, booking","ic":"✂","theme":"lavender","layout":"brochure","tagline":"Hair and beauty in your town.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Write one line that tells people what you offer.","sections":[
   {"title":"Welcome","text":"Write a few words about what you do and how you work.","kind":"text"},
   {"title":"Opening hours","text":"Write the days you are closed, or remove this line.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]},
   {"title":"Get in touch","text":"Replace these buttons with your own number and address.","kind":"buttons","rows":[["call","+00 000 000000","Call to book"],["whatsapp","+00 000 000000","Message on WhatsApp"],["find","Your street 1, Your town","Find us"]]}]},
  {"slug":"prices","title":"Prices","heading":"Prices","intro":"What a visit costs.","sections":[
   {"title":"Prices","text":"Example prices: replace them with yours.","kind":"prices","rows":[["Hair","",""],["Cut and blow-dry","your note","€00"],["Colour","from","€00"],["Beauty","",""],["Your treatment","","€00"]]}]},
  {"slug":"book","title":"Book","heading":"Book an appointment","intro":"Leave your number and say what you would like.","sections":[
   {"title":"Ask for an appointment","text":"Write when you answer, for example: the same day.","kind":"callback","rows":[["Ask for an appointment"]]}]}]},
{"id":"trade","label":"Trades and local services","hint":"Call button, services, prices, visits","ic":"⚒","theme":"ocean","layout":"brochure","tagline":"Write your trade and where you work, for example: Plumber in Leeds.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Write the jobs you take on, for example: repairs, new fittings, emergencies.","sections":[
   {"title":"Call me","text":"Replace this number with yours.","kind":"buttons","rows":[["call","+00 000 000000",""]]},
   {"title":"Where I work","text":"Write the towns and areas you cover.","kind":"text"},
   {"title":"Opening hours","text":"Write when people can call, and whether you take emergencies.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]}]},
  {"slug":"prices","title":"Prices","heading":"Services and prices","intro":"Write how you charge, for example: free quotes.","sections":[
   {"title":"Services and prices","text":"Example prices: replace them with yours.","kind":"prices","rows":[["Call-out","first hour","€00"],["Your first job","from","€00"],["Your second job","from","€00"]]}]},
  {"slug":"visit","title":"Ask for a visit","heading":"Ask for a visit","intro":"Say what needs doing and which day suits you.","sections":[
   {"title":"Ask for a visit","text":"Write when you will answer, for example: the same day.","kind":"callback","rows":[["Ask for a visit"]]}]}]},
{"id":"artist","label":"Artist or portfolio","hint":"Gallery, about, commissions","ic":"✎","theme":"ink","layout":"magazine","tagline":"Art made by hand.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Recent work.","sections":[
   {"title":"Hello","text":"Write a few words about your art and what it is about.","kind":"text"}]},
  {"slug":"gallery","title":"Gallery","heading":"Gallery","intro":"My work.","sections":[
   {"title":"Gallery","text":"Add your pictures here with this section's photo button.","kind":"text"}]},
  {"slug":"about","title":"About","heading":"About","intro":"The person behind the work.","sections":[
   {"title":"About me","text":"Tell people where you work, what you use and what inspires you.","kind":"text"}]},
  {"slug":"commissions","title":"Commissions","heading":"Commissions","intro":"Ask for something made for you.","sections":[
   {"title":"Commission prices","text":"Example prices: replace them with yours.","kind":"prices","rows":[["Small drawing","A5, one subject","€60"],["Portrait","A3","€150"],["Large piece","Ask me","from €300"]]},
   {"title":"Ask about a commission","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Ask about a commission"]]}]}]},
{"id":"photographer","label":"Photographer","hint":"Gallery, packages, enquiry","ic":"◉","theme":"graphite","layout":"catalog","tagline":"Photographs that tell your story.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Portraits, events and places.","sections":[
   {"title":"Hello","text":"Write a few words about how you work and what you shoot.","kind":"text"}]},
  {"slug":"portfolio","title":"Portfolio","heading":"Portfolio","intro":"Recent work.","sections":[
   {"title":"Portfolio","text":"Add your best photos here with this section's photo button.","kind":"text"}]},
  {"slug":"packages","title":"Packages","heading":"Packages","intro":"What you can book.","sections":[
   {"title":"Packages","text":"Example packages: replace them with yours.","kind":"prices","rows":[["Mini session","30 minutes, 10 photos","€90"],["Full session","2 hours, 40 photos","€240"],["Event","Per hour","€120"]]}]},
  {"slug":"clients","title":"Clients","heading":"What clients say","intro":"Kind words.","sections":[
   {"title":"What clients say","text":"Example words: replace them with real ones, and ask first.","kind":"quotes","rows":[["Your first client quote goes here.","First name"],["Your second client quote goes here.","Another name"]]}]},
  {"slug":"contact","title":"Contact","heading":"Contact","intro":"Let us talk about your shoot.","sections":[
   {"title":"Send an enquiry","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Send an enquiry"]]}]}]},
{"id":"freelancer","label":"Freelancer or consultant","hint":"Services, clients, questions","ic":"✔","theme":"minimal","layout":"editorial","tagline":"Clear help with your project.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"How I can help you.","sections":[
   {"title":"Hello","text":"Say in one or two sentences what you do and who for.","kind":"text"},
   {"title":"Get in touch","text":"Replace these buttons with your own number and email.","kind":"buttons","rows":[["email","you@example.com","Email me"],["call","+00 000 000000","Call me"]]}]},
  {"slug":"services","title":"Services","heading":"Services","intro":"What I offer.","sections":[
   {"title":"Your first service","text":"Describe it in a sentence.","kind":"text"},
   {"title":"Your second service","text":"Describe it in a sentence.","kind":"text"},
   {"title":"Your third service","text":"Describe it in a sentence.","kind":"text"}]},
  {"slug":"clients","title":"Clients","heading":"What clients say","intro":"Kind words.","sections":[
   {"title":"What clients say","text":"Example words: replace them with real ones, and ask first.","kind":"quotes","rows":[["Your first client quote goes here.","Name, company"],["Your second client quote goes here.","Name, company"]]}]},
  {"slug":"questions","title":"Questions","heading":"Questions and answers","intro":"Good to know.","sections":[
   {"title":"Questions and answers","text":"Replace these with the questions you hear most.","kind":"questions","rows":[["How do we start?","Write how a first call works."],["What does it cost?","Write how you price your work."]]}]},
  {"slug":"contact","title":"Contact","heading":"Contact","intro":"Ask for a call.","sections":[
   {"title":"Ask for a call back","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Ask for a call back"]]}]}]},
{"id":"tutor","label":"Tutor or teacher","hint":"Subjects, timetable, enquiry","ic":"✐","theme":"sage","layout":"catalog","tagline":"Lessons that help.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Learning made clear.","sections":[
   {"title":"Hello","text":"Write who you teach and how your lessons work.","kind":"text"}]},
  {"slug":"subjects","title":"Subjects","heading":"Subjects and rates","intro":"What I teach.","sections":[
   {"title":"Subjects and rates","text":"Example subjects: replace them with yours.","kind":"prices","rows":[["Your first subject","per hour","€35"],["Your second subject","per hour","€40"],["Exam preparation","per hour","€45"]]}]},
  {"slug":"timetable","title":"Timetable","heading":"Weekly timetable","intro":"When I teach.","sections":[
   {"title":"Weekly timetable","text":"Example times: replace them with yours.","kind":"timetable","rows":[["Monday","16:00","17:00","Your first subject"],["Wednesday","17:00","18:00","Your second subject"],["Saturday","10:00","12:00","Exam preparation"]]}]},
  {"slug":"parents","title":"Parents","heading":"What parents say","intro":"Kind words.","sections":[
   {"title":"What parents say","text":"Example words: replace them with real ones, and ask first.","kind":"quotes","rows":[["Your first quote goes here.","A parent"],["Your second quote goes here.","Another parent"]]}]},
  {"slug":"contact","title":"Contact","heading":"Contact","intro":"Ask for a lesson.","sections":[
   {"title":"Send an enquiry","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Send an enquiry"]]}]}]},
{"id":"fitness","label":"Fitness, coach or yoga","hint":"Classes, prices, questions","ic":"☀","theme":"neon","layout":"poster","tagline":"Move well, feel good.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Join a class.","sections":[
   {"title":"Hello","text":"Write who your classes are for and what to expect.","kind":"text"},
   {"title":"Get in touch","text":"Replace these buttons with your own number and email.","kind":"buttons","rows":[["whatsapp","+00 000 000000","Message me on WhatsApp"],["email","you@example.com","Email me"]]}]},
  {"slug":"classes","title":"Classes","heading":"Class timetable","intro":"Every week.","sections":[
   {"title":"Class timetable","text":"Example classes: replace them with yours.","kind":"timetable","rows":[["Monday","18:00","19:00","Your first class"],["Wednesday","07:30","08:30","Your second class"],["Saturday","09:00","10:00","Your third class"]]}]},
  {"slug":"prices","title":"Prices","heading":"Prices","intro":"What it costs.","sections":[
   {"title":"Prices","text":"Example prices: replace them with yours.","kind":"prices","rows":[["Single class","","€12"],["10 classes","valid 3 months","€100"],["Monthly","all classes","€60"]]}]},
  {"slug":"questions","title":"Questions","heading":"Questions and answers","intro":"Good to know.","sections":[
   {"title":"Questions and answers","text":"Replace these with the questions you hear most.","kind":"questions","rows":[["Do I need experience?","Write who can join."],["What should I bring?","Write what to bring."]]}]}]},
{"id":"event","label":"Event, wedding or party","hint":"Date, schedule, RSVP","ic":"♥","theme":"rose","layout":"poster","tagline":"Join us for a day to remember.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"We would love to see you.","sections":[
   {"title":"The date and place","text":"Replace this with your own.","kind":"dates","rows":[["2027-06-19","","Your event","Venue name, Town",""]]},
   {"title":"Welcome","text":"Write a warm line for your guests.","kind":"text"}]},
  {"slug":"schedule","title":"Schedule","heading":"The day","intro":"What happens when.","sections":[
   {"title":"The day","text":"Example times: replace them with yours.","kind":"timeline","rows":[["14:00","Welcome","Venue name"],["15:00","Your first moment","Garden"],["18:00","Dinner","Main hall"],["21:00","Party","Main hall"]]}]},
  {"slug":"questions","title":"Questions","heading":"Questions and answers","intro":"Good to know.","sections":[
   {"title":"Questions and answers","text":"Replace these with what guests ask.","kind":"questions","rows":[["Where can I park?","Write where guests can park."],["What should I wear?","Write the dress code."]]}]},
  {"slug":"rsvp","title":"RSVP","heading":"RSVP","intro":"Tell us you are coming.","sections":[
   {"title":"RSVP","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["RSVP"]]}]}]},
{"id":"club","label":"Club, community or team","hint":"When we meet, dates, join","ic":"⚑","theme":"forest","layout":"editorial","tagline":"Come and join us.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Everyone is welcome.","sections":[
   {"title":"Hello","text":"Write what your group does and who it is for.","kind":"text"},
   {"title":"When we meet","text":"Example times: replace them with yours.","kind":"timetable","rows":[["Tuesday","19:00","21:00","Your regular meeting"]]}]},
  {"slug":"dates","title":"Dates","heading":"Upcoming dates","intro":"What is coming up.","sections":[
   {"title":"Upcoming dates","text":"Example dates: replace them with yours.","kind":"dates","rows":[["2027-05-08","","Your first event","Meeting place",""],["2027-06-14","","Your second event","Meeting place",""]]}]},
  {"slug":"join","title":"Join","heading":"How to join","intro":"Come along.","sections":[
   {"title":"How to join","text":"Write how a new person can join and what it costs.","kind":"text"},
   {"title":"Join us","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Join us"]]}]},
  {"slug":"contact","title":"Contact","heading":"Contact","intro":"Get in touch.","sections":[
   {"title":"Get in touch","text":"Replace these buttons with your own number and email.","kind":"buttons","rows":[["email","you@example.com","Email me"],["call","+00 000 000000","Call me"]]}]}]},
{"id":"cv","label":"CV or personal profile","hint":"Experience, skills, links","ic":"☰","theme":"ink","layout":"sidebar","tagline":"My work and my story.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"A short hello.","sections":[
   {"title":"Hello","text":"Write two or three sentences about who you are and what you do.","kind":"text"},
   {"title":"Find me online","text":"Where to see more of me.","kind":"links","rows":[["","https://www.linkedin.com/in/yourname"],["","https://github.com/yourname"]]}]},
  {"slug":"experience","title":"Experience","heading":"Experience and education","intro":"Where I have been.","sections":[
   {"title":"Experience","text":"Example entries: replace them with yours.","kind":"timeline","rows":[["2022–now","Your current role","Company, Town"],["2019–2022","Your earlier role","Company, Town"]]},
   {"title":"Education","text":"Example entries: replace them with yours.","kind":"timeline","rows":[["2015–2019","Your degree","School, Town"]]}]},
  {"slug":"skills","title":"Skills","heading":"Skills","intro":"What I am good at.","sections":[
   {"title":"Skills","text":"Your first skill, your second skill, your third skill.","kind":"text"}]},
  {"slug":"contact","title":"Contact","heading":"Contact","intro":"Let us talk.","sections":[
   {"title":"Get in touch","text":"Replace these buttons with your own number and email.","kind":"buttons","rows":[["email","you@example.com","Email me"],["call","+00 000 000000","Call me"]]}]}]},
{"id":"personal","label":"Personal page or hobby","hint":"About me, photos, posts","ic":"☺","theme":"sage","layout":"editorial","tagline":"Write one line about you or your hobby.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Write a short hello to your visitors.","sections":[
   {"title":"Hello","text":"Write a few lines about yourself or the thing you love doing.","kind":"text"}]},
  {"slug":"posts","title":"Posts","heading":"Posts","intro":"Photos and notes, straight from my phone.","sections":[
   {"title":"Latest","text":"Newest first.","kind":"collection"}]},
  {"slug":"photos","title":"Photos","heading":"Photos","intro":"Pictures I like.","sections":[
   {"title":"Photos","text":"Add your photos here with this section's photo button.","kind":"text"}]},
  {"slug":"about","title":"About","heading":"About me","intro":"A little more about me.","sections":[
   {"title":"About me","text":"Write what you do, what you like and how people can reach you.","kind":"text"}]}]},
{"id":"maker","label":"Maker or small shop","hint":"Products, ordering, markets","ic":"❖","theme":"sand","layout":"catalog","tagline":"Made with care.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Handmade, one by one.","sections":[
   {"title":"Hello","text":"Write a few words about what you make and how.","kind":"text"}]},
  {"slug":"products","title":"Products","heading":"Products","intro":"What I make.","sections":[
   {"title":"Products","text":"Example products: replace them with yours.","kind":"prices","rows":[["Your first product","short description","€20"],["Your second product","","€35"],["Gift set","","€55"]]}]},
  {"slug":"order","title":"Order","heading":"How to order","intro":"Ask for what you like.","sections":[
   {"title":"How to order","text":"Write how ordering works, how long it takes and how you ship.","kind":"text"},
   {"title":"Order","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Order"]]}]},
  {"slug":"find","title":"Find us","heading":"Where to find us","intro":"Markets and opening hours.","sections":[
   {"title":"Markets","text":"Example dates: replace them with yours.","kind":"dates","rows":[["2027-05-15","","Your first market","Market square, Town",""],["2027-06-12","","Your second market","Another market, Town",""]]},
   {"title":"Opening hours","text":"Write the days you are closed, or remove this line.","kind":"hours","rows":[["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]}]}]},
{"id":"podcast","label":"Podcast or newsletter","hint":"Listen, episodes, about","ic":"◎","theme":"lagoon","layout":"magazine","tagline":"Write how often a new episode comes out.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Listen or subscribe.","sections":[
   {"title":"Listen or subscribe","text":"Pick where you listen.","kind":"links","rows":[["","https://podcasts.apple.com/podcast/yourshow"],["","https://open.spotify.com/show/yourshow"],["","https://yourshow.substack.com"]]},
   {"title":"Episodes","text":"Browse the latest entries.","kind":"collection"}]},
  {"slug":"about","title":"About","heading":"About","intro":"What the show is about.","sections":[
   {"title":"About the show","text":"Write what the show is about and who makes it.","kind":"text"}]},
  {"slug":"contact","title":"Contact","heading":"Contact","intro":"Say hello.","sections":[
   {"title":"Get in touch","text":"Replace these buttons with your own number and email.","kind":"buttons","rows":[["email","you@example.com","Email me"],["call","+00 000 000000","Call me"]]}]}]},
{"id":"holiday","label":"Holiday home or room","hint":"Photos, prices, enquiry","ic":"⌂","theme":"ocean","layout":"brochure","tagline":"A place to stay.","pages":[
  {"slug":"home","title":"Home","heading":"Home","intro":"Come and stay.","sections":[
   {"title":"Welcome","text":"Write a few words about the place and where it is.","kind":"text"},
   {"title":"What is included","text":"Bed linen, towels, kitchen, wifi: write what guests get.","kind":"text"}]},
  {"slug":"photos","title":"Photos","heading":"Photos","intro":"Have a look around.","sections":[
   {"title":"Photos","text":"Add your photos here with this section's photo button.","kind":"text"}]},
  {"slug":"prices","title":"Prices","heading":"Prices","intro":"By season.","sections":[
   {"title":"Prices by season","text":"Example prices: replace them with yours.","kind":"prices","rows":[["Low season","per night","€70"],["High season","per night","€110"],["Cleaning","once","€40"]]}]},
  {"slug":"questions","title":"Questions","heading":"Questions and answers","intro":"Good to know.","sections":[
   {"title":"Questions and answers","text":"Replace these with what guests ask.","kind":"questions","rows":[["When can I arrive?","Write check-in and check-out times."],["Are pets welcome?","Write your rules."]]}]},
  {"slug":"enquiry","title":"Enquiry","heading":"Ask for dates","intro":"Tell us when you would like to come.","sections":[
   {"title":"Send an enquiry","text":"Write when you will answer, for example: within a day.","kind":"callback","rows":[["Send an enquiry"]]}]}]}
];
/* Words and rows a kit or the app put there for the owner to replace. Not edited, they are never shown to visitors: the published
   page leaves them out (a section or page with nothing else is left out too), the editor shows them as notes for the owner and
   Publish lists them. The engine (mobile-core kit_rows.rs) reads these same lists and the kits above. */
g.PocketStockTexts=["Example numbers: replace them with your own.","Brands and teams, say hello.","Tell brands what you make and who watches. Two short sentences are enough.","Write when you will answer, for example: within a day.","Write a few words about your salon and the people who work there.","Write when you call people back, for example: the same day.","Write an introduction here.","Tap to add content.","Tap here to write.","Tap to write.","Describe this page here.","Tap to write about this.","Write your email address here, for example you@example.com.",
 "Tap a button to get in touch.","When you can come by.","What things cost.","Leave your number and say what it is about.","Tap a link to follow me.","A few numbers about me.","Dates for your diary.",
 "Kind words from people I have worked with.","The things people ask most.","Where I have been and what I did.","Every week, at these times.",
 "Photos from this phone.","Photo from this phone.","Video from this phone.","Photos and notes, straight from my phone.","Newest first.","A line under the name: what you do and where."];
g.PocketStockTitles=["New section","First section"];
g.PocketStockRows=[["numbers",["10k","Followers"]],["numbers",["120","Posts"]],["numbers",["3","Years creating"]],["prices",["Breakfast","",""]],["prices",["Your breakfast","short description","€9"]],["prices",["Cakes","",""]],["prices",["Your cake","by the slice","€4"]],["prices",["Tea","","€3"]]];
// The kits in other languages (kits.<lang>.js, loaded first): the same kits in the site's language, and their stock words too, so a
// German site never shows its examples either. English is PocketKits itself.
(function(){
  var more=g.PocketKitsLang||{};
  g.PocketKitsByLang={en:g.PocketKits};g.PocketKitWords={};g.PocketCafeMenu={};
  Object.keys(more).forEach(function(lang){
    var L=more[lang];g.PocketKitsByLang[lang]=L.PocketKits;g.PocketCafeMenu[lang]=L.PocketCafeMenu;
    g.PocketKitWords[lang]={};L.PocketKits.forEach(function(k){g.PocketKitWords[lang][k.id]={label:k.label,hint:k.hint};});
  });
})();
(function(){
  var texts={},rows={},more=g.PocketKitsLang||{},titles=g.PocketStockTitles.slice();
  Object.keys(more).forEach(function(lang){var L=more[lang];
    L.PocketStockTexts.forEach(function(t){texts[t]=1;});L.PocketStockTitles.forEach(function(t){titles.push(t);});
  });
  // An example price is the same example in any currency ("€00", "£00", "00 €").
  function key(kind,row){
    return kind+'|'+(row||[]).map(function(c,i){c=String(c==null?'':c).trim();return kind==='buttons'&&i===1&&/^(call|whatsapp)$/.test(row[0])?c.replace(/[ .()-]/g,''):kind==='prices'&&i===2?c.replace(/€|£|\$|CHF|\s/g,''):c;}).join('|');
  }
  g.PocketStockTexts.forEach(function(t){texts[t]=1;});
  g.PocketStockRows.forEach(function(r){rows[key(r[0],r[1])]=1;});
  Object.keys(more).forEach(function(lang){more[lang].PocketStockRows.forEach(function(r){rows[key(r[0],r[1])]=1;});});
  Object.keys(g.PocketKitsByLang).forEach(function(lang){g.PocketKitsByLang[lang].forEach(function(k){
    texts[k.tagline]=1;
    k.pages.forEach(function(p){texts[p.intro]=1;(p.sections||[]).forEach(function(s){texts[s.text]=1;if(s.kind!=='hours'&&s.kind!=='callback')(s.rows||[]).forEach(function(r){rows[key(s.kind,r)]=1;});});});
  });});
  function text(t){return !!texts[String(t==null?'':t).trim()];}
  function title(t){return titles.indexOf(String(t==null?'':t).trim())>=0;}
  function row(kind,r){return !!rows[key(kind,r)];}
  function hoursEmpty(s){return s.kind==='hours'&&(s.rows||[]).every(function(r){return !(r||[]).some(function(c){return String(c||'').trim();});});}
  // The rows visitors see: not the examples, and no opening hours without a single time.
  // A price list's group heading (an item alone) stays when it still has a row of the owner's under it.
  function head(s,r){return s.kind==='prices'&&!String(r[1]||'').trim()&&!String(r[2]||'').trim();}
  function live(s){
    if(hoursEmpty(s))return [];
    var kept=(s.rows||[]).filter(function(r){return s.kind==='hours'||s.kind==='callback'||head(s,r)||!row(s.kind,r);});
    return kept.filter(function(r,i){if(!head(s,r))return true;var next=kept[i+1];return !!next&&!head(s,next);});
  }
  // The first call button on Home is shown at the very top of the page, so its section does not show it again.
  function heroCall(plan){
    var home=(plan.pages||[]).find(function(p){return p.slug==='home';});if(!home)return null;
    for(var i=0;i<(home.sections||[]).length;i++){var s=home.sections[i];if(s.kind!=='buttons')continue;var r=live(s).find(function(r){return r[0]==='call';});if(r)return {index:i,row:r};}
    return null;
  }
  function sectionShown(plan,page,s,i){
    if(s.kind==='collection')return (plan.pages||[]).some(function(p){return p.parent===page.slug;});
    if(s.image||(s.images||[]).length||s.video||s.kind==='callback')return true;
    if(String(s.text||'').trim()&&!text(s.text))return true;
    var rows=live(s),call=page.slug==='home'&&heroCall(plan);
    if(call&&call.index===i)rows=rows.filter(function(r){return r!==call.row;});
    return rows.length>0;
  }
  function pageShown(plan,page){
    if(page.slug==='home'||page.parent||page.slug==='guestbook')return true;
    if(String(page.intro||'').trim()&&!text(page.intro)&&String(page.intro).trim()!==String(page.heading||'').trim())return true;
    return (page.sections||[]).some(function(s,i){return sectionShown(plan,page,s,i);});
  }
  // What Publish lists: each thing that is still the kit's, with where it is. `field` is what the editor opens; `what` and `section`
  // let the app say it in its own language (label is the English).
  function leftovers(plan){
    var out=[];
    if(text(plan.tagline))out.push({slug:'home',field:'tagline',what:'tagline',label:'The line under the site name'});
    (plan.pages||[]).forEach(function(p){
      if(p.parent)return;
      var name=p.title||p.slug;
      if(!pageShown(plan,p)){out.push({slug:p.slug,field:'page',page:name,what:'page',label:'Nothing written on it yet, so it is left out of the menu'});return;}
      if(text(p.intro))out.push({slug:p.slug,field:'intro',page:name,what:'intro',label:'The words under the heading'});
      (p.sections||[]).forEach(function(s,i){
        var name2=s.title||'A section',own=s.title||'';
        if(text(s.text))out.push({slug:p.slug,field:'text',index:i,page:name,what:'text',section:own,label:name2+': the words under it'});
        if(s.kind==='hours'&&hoursEmpty(s))out.push({slug:p.slug,field:'rows',index:i,page:name,what:'hours',section:own,label:name2+': no times yet'});
        else if(s.kind!=='hours'&&s.kind!=='callback'&&(s.rows||[]).some(function(r){return !head(s,r)&&row(s.kind,r);}))out.push({slug:p.slug,field:'rows',index:i,page:name,what:s.kind==='buttons'?'buttons':s.kind==='links'?'links':'rows',section:own,label:name2+': example '+(s.kind==='buttons'?'buttons':s.kind==='links'?'links':'rows')});
      });
    });
    return out;
  }
  g.PocketStock={text:text,title:title,row:row,live:live,heroCall:heroCall,sectionShown:sectionShown,pageShown:pageShown,leftovers:leftovers};
})();
})(typeof globalThis!=='undefined'?globalThis:this);
