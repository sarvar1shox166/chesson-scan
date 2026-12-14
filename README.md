# chess.on avto-ban skaneri

GitHub Actions har soatda `scan.mjs` ni ishga tushiradi: botdan yangi reytingli partiyalarni oladi
(`/api/scan/queue`), Stockfish bilan tahlil qiladi va aniqlikni qaytaradi (`/api/scan/result`).
Avto-ban qarori botning o'zida (src/ban.js), chegaralar botda `/avtoban` bilan o'zgaradi.
chess.on turnirlari (pullik, kunlik arena, adminlar ochgani) va shikoyat qilingan partiyalar navbatda `deep=1` bilan keladi —
ular chuqurroq tahlil qilinadi (`SCAN_DEEP_DEPTH` 18, `SCAN_DEEP_MOVETIME` 1000 ms), qolganlari 14 / 400 ms.

## Bir marta sozlash
1. Shu papka (`scan.mjs` + `.github/`) — alohida GitHub repo. Ochiq (public) repo'da Actions daqiqalari bepul va cheksiz.
   Kodda sir yo'q.
2. Repo → Settings → Secrets and variables → Actions:
   - `SCAN_URL` = bot Worker'ining manzili (`https://…workers.dev`)
   - `SCAN_KEY` = Worker'dagi `SCAN_KEY` siri bilan bir xil (`npx wrangler secret put SCAN_KEY`)
3. Actions → «chess.on avto-ban skaneri» → Run workflow (birinchi sinov).
