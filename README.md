# Játékmester admin szerver — IP-kitiltás és karbantartás

Kis Node.js szolgáltatás Render ingyenes csomagjára. A játék induláskor
megkérdezi a szervert (`GET /check`), a szerver látja a készülék
IP-címét (Render proxy mögött az `x-forwarded-for` fejlécből), és
válaszol: kitiltott-e az IP / eszköz / e-mail, van-e karbantartás
vagy hirdetmény.

## Telepítés Renderre (ingyenes)

1. A `server/` mappa tartalma kerüljön egy GitHub repóba
   (vagy a teljes projekt, Renderen Root Directory = `server`).
2. Render → New → Web Service → a repó kiválasztása.
   - Runtime: Node, Plan: **Free**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - (Vagy Blueprint: a `render.yaml` alapján.)
3. Environment változó: `ADMIN_TOKEN` = erős, titkos token
   (legalább 32 véletlen karakter). **Soha ne írd kódba vagy repóba.**
   Ugyanezt a tokent kell Rafaelnek egyszer beírnia az app rejtett
   admin paneljén (🌐 IP-kitiltás szakasz); ott csak a készülékén
   tárolódik.
4. Deploy után a szolgáltatás címe pl.
   `https://jatekmester-admin.onrender.com` — ezt kell beírni az
   appba (`SERVER_URL` az `admin91.js`-ben, vagy az admin panelen
   a „Szerver címe” mezőbe) és APK-t újraépíteni.

Fizetési mód nem kell az ingyenes csomaghoz.

## API

- `GET /check?device=JM-XXXX&email=...` →
  `{banned, reason, maintenance, announcement, configVersion}`
- Admin (fejléc: `Authorization: Bearer <ADMIN_TOKEN>`):
  - `GET /admin/state` → látott IP-k/eszközök/e-mailek, kitiltások
  - `POST /admin/ban` `{tipus: "ip"|"device"|"email", id, ok}`
  - `POST /admin/unban` `{tipus, id}`
  - `POST /admin/config` `{maintenance, announcement}`

Rafael saját e-mail címe sosem tiltható ki.

## Őszinte korlátok

- **Render free alvás**: inaktivitás után a szolgáltatás elalszik,
  az első kérés akár ~1 percig tarthat. Az app ezért időkorláttal
  kérdez, és ha a szerver nem válaszol, a játék normálisan működik
  (senki nem záródik ki a szerver alvása miatt).
- **Ideiglenes lemez**: az állapot `state.json` fájlban van; Render
  free csomagban újraindítás/deploy után elveszhet. Tartós tároláshoz
  később Drive- vagy adatbázis-alapú állapot kell.
- **IP-kitiltás korlátai**: sok felhasználó IP-címe változik,
  VPN-nel megkerülhető, egy IP mögött többen is lehetnek
  (család, iskola, mobilhálózat). Ezért az eszköz- és
  fiók-kitiltás is megmarad mellette.

## Adatvédelem

A szerver csak IP-címet, véletlen eszközazonosítót és (bejelentkezés
esetén) e-mail címet kezel, kizárólag karbantartás és kitiltás
céljára. A látott bejegyzések listája legfeljebb 500 elem; kitiltás
esetén az adat a feloldásig megmaradhat. Ez szerepel az app
adatvédelmi szabályzatában is. Kapcsolat: Rafael Gusztáv,
rafaelgusztav63@gmail.com, 06501266075.
