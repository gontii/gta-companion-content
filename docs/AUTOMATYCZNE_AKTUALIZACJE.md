# Automatyczne aktualizacje treści

Stan na 16.09.2026: automatyczne publikowanie włączone. Worker działa w trybie `publish` (aktualne identyfikatory w ostatnim odbiorze poniżej); GitHub `CONTENT_WRITER=cloudflare` blokuje poprzedniego autora KV. Pierwszą rewizję, pełną zgodność chronionego API i zapis historii potwierdzono. Poniższe wpisy z 15.09 opisują wcześniejsze etapy odbioru.

## Podział odpowiedzialności

Cloudflare Worker `gta-companion-content-updater` przyjmuje żądania i nadzoruje harmonogram. Jeden SQLite Durable Object `weekly-publication` przechowuje daty, fakty, poprzednią publikację, rezerwacje limitów i kolejkę historii. Nie obsługuje ruchu użytkowników aplikacji. `CONTENT_KV/weekly:latest` obsługuje nadal chronione API Pages.

GitHub Actions `content-relay.yml` odbiera historię i synchronizuje zgłoszenia błędów. Używa krótkotrwałego `github.token` z prawami `contents:write` i `issues:write`. Worker nie otrzymuje tokenu GitHub. Opóźnienie lub awaria Actions nie zatrzymuje publikacji w KV. Przekaźnik sprawdza także sygnał nadzorcy Cloudflare; brak przez 45 minut jest osobnym zdarzeniem. Kontrola z GitHub sama może się opóźnić.

Sekret `AUTOMATION_TOKEN` w Workerze odpowiada sekretowi `CONTENT_AUTOMATION_TOKEN` w GitHub. Daje dostęp wyłącznie do statusu, zlecenia sprawdzenia, odbioru/potwierdzenia historii i przekazania testowego tokenu aplikacji. Nie przyjmuje dowolnej treści do publikacji. `SUPADATA_API_KEY` występuje wyłącznie w sekretach Workera. Niczego nie zapisujemy do `.env` ani do historii Git.

Rollback i wstrzymanie publikacji wymagają osobnego sekretu Workera `OPERATOR_TOKEN`, przechowywanego wyłącznie lokalnie u właściciela. Token przekaźnika GitHub nie może wywołać `/rollback`; bez ustawionego `OPERATOR_TOKEN` trasa odpowiada 404.

## Kanał główny i zapasowy — 01.11.2026

Kanał główny publikuje sam. Worker `gta-companion-content-updater` ma cron `*/15 * * * *`, budzi Durable Object i zapisuje KV. Nie dostaje tokenu GitHub. Historię `weekly/` odbiera przekaźnik na VM GCP, co godzinę, tym samym `scripts/github-relay.mjs` z `CONTENT_INCIDENTS_MODE=external`. Alarmy idą wtedy do Cloud Monitoring, nie do Issues. Opóźnienie GitHub Actions nie zatrzymuje zapisu KV.

Aktywny odbiór historii to przekaźnik GCP. Workflow `.github/workflows/content-relay.yml` ma w pliku cron `7,22,37,52 * * * *` i `workflow_dispatch`, ale od późniejszej zmiany na `main` jest wycofany i wyłączony, a jego sekret usunięty. Nie publikuje KV. Wejście `dry_run` (albo lokalnie `RELAY_DRY_RUN=true`) wykonuje tylko `GET /status` i `GET /outbox`: bez commita, bez `POST /ack` i bez zgłoszeń. Ten sam skrypt obsługuje GCP, więc czytelny błąd HTTP dotyczy obu.

`update-weekly.yml` nie jest zapasem Workera. Job jest pomijany, gdy zmienna GitHub `CONTENT_WRITER` ma wartość `cloudflare`. Włączenie go przy `PUBLICATION_MODE=publish` utworzyłoby drugiego autora KV.

Trasy przekaźnika to `GET /status`, `GET /outbox`, oraz przy zwykłym przebiegu `POST /check`, `POST /probe-tgg` i `POST /ack`. Ścieżka redeem i `POST /smoke-token` zostały usunięte na `main`: redeem zwraca 410 po zakończeniu bety, a status ma `needsSmokeToken: false`. `CONTENT_UPDATER_URL` może mieć prefiks ścieżki; skrypt dokleja nazwę trasy do tego prefiksu, a nie zastępuje go. Worker rozpoznaje ścieżkę równą trasie albo kończącą się na nią. Rozpoznanie prefiksu w już wdrożonym Workerze wymaga osobnego wdrożenia tego kodu.

HTTP 404 z treścią `Not found` oznacza albo zły sekret `AUTOMATION_TOKEN` (musi być zgodny z sekretem `CONTENT_AUTOMATION_TOKEN` używanym przez przekaźnik), albo nieznaną ścieżkę. Przekaźnik wypisuje metodę i trasę. Host bez tego Workera (Cloudflare `1042`) jest opisany osobno. Przebieg 41250039118 z 31.10.2026 dostał taki 404 na `GET /status` adresu `https://gta-companion-content-updater.gonti-stream.workers.dev`, podczas gdy przekaźnik GCP nadal zapisywał historię tym samym skryptem. Sam kod `main` nadal zgłaszał tylko `Automat HTTP 404`, bez trasy i bez rozróżnienia tokenu od ścieżki.

Między 13 a 21.10.2026 przebieg GitHub kończył się 54 razy przed odbiorem historii, bo `needsSmokeToken` było prawdziwe, a redeem zwracał HTTP 401 `access_required`. To jest już usunięte na `main` razem z martwą sesją bety; tej ścieżki nie przywracamy.

## Daty i publikacja

`temporal.mjs` jest kontraktem współdzielonym z aplikacją przez `node scripts/sync-temporal.mjs /katalog/aplikacji`. Wszystkie czasy wynikowe są UTC, reguły dnia używają `Europe/Warsaw`, z obsługą czasu letniego i zimowego. Przy dacie bez godziny start jest szacowany na 11:00. Zwykły okres tygodniowy czwartek–środa wygasa o 11:00 w następny czwartek, a nie o północy. GTA+, krótsze wydarzenia i oddzielne okresy kwalifikacji/odbioru zachowują własne daty; dotychczasowe szacunki ich godzin nie są potwierdzonym resetem. Oba szacunki są oznaczone; nie stanowią potwierdzonej godziny resetu. Dokładne godziny przyjmujemy wyłącznie z udokumentowaną strefą i dowodem w źródle.

Czwartek: od 08:00 do 12:00 co 30 minut, włącznie, oraz przygotowanie o 10:50. Wtorek, środa i pozostałe dni zmian: co 15 minut od 08:50 do 12:05. Oczekiwanie na dane lub oficjalną korektę: dalej co godzinę do 22:05 i od kolejnego poranka. W każdą środę dodatkowo o 19:00 czasu polskiego, niezależnie od oczekiwania na nowe dane; od 16.09.2026. Jednorazowo 16.09 kontrole o 17:00, 18:00, 19:00 i 20:00 zastępują zwykłe odpytywanie w przedziale 17:00–20:59. Pozostałe dni: 10:50, 14:50, 18:50. Znane rozpoczęcie ma przygotowanie 10 minut wcześniej i osobny alarm aktywacji. Wygaśnięcie nie wymaga nowego artykułu. Każde przetwarzanie, także błędne i bez zmian, zapisuje kolejny termin i powód.

Fakty przyszłe pozostają w prywatnej kolejce do swojego terminu. Koniec weekendu, okres GTA+, etap wydarzenia i okna zdobycia/odbioru nagrody mają osobne terminy. Znane, wcześniej potwierdzone etapy wydarzenia mogą zmienić listę wyzwania bez nowego artykułu. Poprzednie przyszłe terminy nie znikają przy niepełnym odczycie źródeł.

Publikacja zachowuje `weekId` dla postępu oraz osobny skrót `revision`. Zapis przed wykonaniem operacji KV umożliwia ponowienie identycznej publikacji po awarii. Brak zmiany treści nie tworzy kolejnej rewizji. Poprzednia publikacja pozostaje w obiekcie; Git przechowuje niezmienne pliki `weekly/revisions/<revision>.json`. Kolejka historii jest potwierdzana dopiero po udanym pushu.

Po zapisie KV automat odpytuje publiczny `/api/content-status` co 15 sekund, maksymalnie 4 minuty, aż `app.weekId` i `app.revision` zgodzą się z opublikowanym artefaktem. Oddzielnie sprawdza odmowę 401 na `/api/weekly` bez tokenu. Nieznany wynik i awaria zapisu nie są sukcesem.

## Źródła i limity

1. Potwierdzone fakty Rockstar mają pierwszeństwo.
2. RockstarINTEL i GTABase muszą zgadzać się co do oferty, liczb, platform, członkostwa i dat. Rozbieżność pozostawia pozycję oczekującą.
3. Wyłącznie przy braku bieżącego artykułu w monitorowanych źródłach sprawdzamy odpowiedni film kanału TGG `UC72PuhDwKtZ5MikpGNhPAtA`. Sama dostępność napisów lub tytuł filmu nie są dowodem treści.

Model Workers AI wyodrębnia fakty i fragmenty dowodowe, a kod weryfikuje ich obecność oraz liczby, daty, platformy i GTA+. Nieznane pola nie stają się ofertami. Niepełna aktualizacja ma oznaczone sekcje oczekujące. Ręczne korekty istniejącego tygodnia zachowują identyfikatory i termin ważności. Brak nowego miesięcznego GTA+ nie zatrzymuje sekcji tygodniowych.

Bonus ma własny początek i koniec. „2X Contact Missions (5–11 listopada)” zostaje w tym tygodniu; „4X Contact Missions od 12 listopada” nie wchodzi do wydania 5–11, nawet gdy stoi w tym samym artykule. Zostaje na liście `withheldBonuses` i wraca dopiero w swoim oknie. Fakt, którego cytat podaje inny zakres niż zapisane daty, jest odrzucany (`bonus_period_mismatch`). Opublikowany bonus bez dat albo z oknem poza tygodniem jest usuwany z wydania i wpisany do `bonusPeriodIssues`.

Niepełne wydanie i tak jest publikowane. Dokument aplikacji dostaje `completeness: partial`, listę `missingAreas` i `completenessNote` z wynikiem w postaci `7/11`. Publiczny artykuł dostaje pozycje `pending` z nazwami brakujących obszarów. Alarm `section-completeness` powstaje dopiero w czwartek o 13:00 czasu Europe/Warsaw (dwie godziny po resecie o 11:00), gdy nadal brakuje któregokolwiek z 11 obszarów. Treść alarmu wymienia identyfikator i polską nazwę każdego braku. Istniejący przekaźnik zapisuje ten alarm jako zgłoszenie GitHub; przy `CONTENT_INCIDENTS_MODE=external` przejmuje go Cloud Monitoring. Osobnego webhooka nie dodano.

Parser iGTA przyjmuje zmieniony szyk listy (nazwa przed procentem i odwrotnie), `Free` na początku albo na końcu wiersza, nagłówek kasyna z `&` albo bez dwukropka oraz Prize Ride w formach „Place in the Top” i „Win in the LS Car Meet Series”. Odkrywanie artykułu bierze najnowszy czwartek i toleruje końcowy ukośnik oraz liczebnik porządkowy w adresie. Tytuły TGG rozpoznają sezonowy „GTA … UPDATE” bez słów „GTA Online” oraz formę z nazwą programu po kresce pionowej. Napisy i kanał RSS przy HTTP 429 lub 503 robią krótki backoff, zapisują `Retry-After` pod kluczem `subtitle-429:` i do tego czasu oddają ostatni zapisany transkrypt albo wcześniej wybrany film. Nie powstaje wtedy druga rezerwacja kredytu Supadata.

Supadata: wyłącznie `mode=native`, angielskie napisy ze znacznikami czasu, bez generowania audio i doładowań. Lokalny limit 95 kredytów w ruchomym oknie 32 dni zostawia margines względem darmowych 100 na cykl konta. Cykl konta zaczyna się od rejestracji (tu 15. dnia miesiąca); licznik nie zeruje się przedwcześnie pierwszego dnia miesiąca. Rezerwacja następuje przed żądaniem, także niepewna próba zużywa rezerwację. Do 4 prób w pierwszej dobie, później jedna dziennie. Zadania 202 są odpytywane osobno. Prywatna transkrypcja i wynik wyodrębnienia mają retencję 30 dni; pełna transkrypcja nie trafia do Git ani do aplikacji.

Model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`: limit automatu 8000 neuronów/dobę UTC. Rezerwacja przed wywołaniem zależy od górnej granicy wejścia w bajtach UTF-8 i limitu wyjścia. Licznik pokazuje osobno zużycie wyliczone z tokenów zwróconych przez model, margines 10% + 50 neuronów na wywołanie, oszacowania odpowiedzi bez pomiaru, niepewne próby oraz trwające rezerwacje. Zakończona odpowiedź jest rozliczana także wtedy, gdy jej JSON nie przechodzi walidacji. Niepewny wynik zachowuje rezerwację; historyczny licznik nie jest zerowany podczas migracji. Błąd `ai_local_budget_reserved` oznacza lokalną blokadę ostrożnościową, nie wyczerpanie limitu konta Cloudflare. Wynik modelu jest pamiętany niezależnie od wersji walidatora. Błąd dla niezmienionego źródła ma pierwsze ponowienie po 15 minutach, kolejne po 6 godzinach. Odpowiedź obejmuje maksymalnie 24 najważniejsze fakty ze wszystkich sekcji; wynik jest celowo oznaczony jako częściowy. Osiągnięcie limitu blokuje kolejne wywołania bez zmiany planu usługi. Limit API 120 s, limit odczytu źródła 25 s, ograniczona wielkość odpowiedzi i lista dozwolonych hostów.

Źródła techniczne: [Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [alarmy](https://developers.cloudflare.com/durable-objects/api/alarms/), [limity KV](https://developers.cloudflare.com/kv/platform/limits/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Supadata](https://docs.supadata.ai/get-transcript).

## Uruchomienie i przełączenie

1. `npm ci`, `npm test`, `npx --no-install wrangler types`, `npx --no-install wrangler deploy --dry-run`.
2. Wdrożyć kompatybilną aplikację: wygaśnięcia we wszystkich widokach, odświeżanie po powrocie i co 15 minut, cache API 60 s. Wykonać kontrolę chronionego API.
3. Wdrożyć Worker z `PUBLICATION_MODE=observe`. Skonfigurować sekrety, zmienną GitHub `CONTENT_UPDATER_URL` i uruchomić `content-relay.yml` z `request_check=true`.
4. Potwierdzić odczyt właściwych artykułów i poprawność zaakceptowanych/odrzuconych faktów. Zalogować Supadata w darmowym planie, ustawić klucz bez wypisywania go i sprawdzić rzeczywistą transkrypcję z Cloudflare wraz ze znacznikiem czasu.
5. Dopiero po kontrolach ustawić zmienną GitHub `CONTENT_WRITER=cloudflare` (dotychczasowy job ma tę bramkę), sprawdzić brak trwającego starego publikowania, następnie wdrożyć `PUBLICATION_MODE=publish`.
6. Potwierdzić `publishedRevision == verifiedRevision`, odczyt aplikacji, samoistne wygaśnięcie i wykonanie kolejnego terminu. Dopiero wtedy wynik jest zweryfikowany produkcyjnie.

Ręczne sprawdzenie: `gh workflow run content-relay.yml -f request_check=true --repo gontii/gta-companion-content`. Trafia do tego samego autora publikacji; nie tworzy drugiego zapisu KV.

Zatrzymanie: wdrożyć `PUBLICATION_MODE=observe`. Nie włączać równocześnie starego autora KV. Aplikacja nadal ukrywa wygasłe dane. Ewentualne odtworzenie historycznej rewizji wymaga sprawdzenia jej dat i pozostawienia automatu w obserwacji. Dane z niepewnym terminem nie są przedłużane podczas awarii.

## Odbiór 15.09.2026

Sprawdzono 67/67 testów treści, w tym żądanie podczas odczytu źródła, zachowanie warunku nagrody oraz oddzielne okresy tej samej oferty i powrót zwykłego bonusu po weekendzie. Produkcyjna paczka aplikacji: 113/113 testów, TypeScript, eksport i 13 zasobów; po wdrożeniu 26/26 kontroli HTTP oraz HTTP 200 statystyk S1. Odrębnie bieżący kod aplikacji: 158/158 testów i eksporty JavaScript Android/iOS; nie zastępuje to testu urządzenia ani publikacji sklepowej.

Rzeczywiste odczyty Cloudflare potwierdziły właściwy tygodniowy artykuł Rockstara, RockstarINTEL i GTABase. Odczyt GTA+ jest osobny; niepełny wynik pozostaje oczekujący. Alarmy nadzorcy wystąpiły samoczynnie w odstępach 15 minut. Test wygaśnięcia w przeglądarce wykonano z danymi syntetycznymi wyłącznie lokalnie, także po zatrzymaniu serwera.

Supadata skonfigurowana 15.09 po logowaniu właściciela: klucz jest szyfrowanym sekretem Workera, panel pokazuje 100 kredytów i brak dodatkowego pakietu. Po zapisaniu klucza Workera należy uruchomić `gh workflow run content-relay.yml -f probe_tgg=true --repo gontii/gta-companion-content`. Ta próba działa wyłącznie w obserwacji, pobiera transkrypcję z Cloudflare i zapisuje wynik `tggProbe`; nie omija warunku wyboru źródła w normalnej publikacji. Weryfikacja faktów i znaczników czasu oraz pozytywny wynik pozostają obowiązkowe przed przełączeniem.

Przekaźnik GitHub: przebieg `34997722369` zakończony sukcesem. Odnowiony token dał HTTP 200 z `private, max-age=60` na chronionym API; status przechowuje `apiAccessCheck`, bez tokenu. Testy ekstrakcji wykorzystały dzienny limit automatu: `ai_free_budget_exhausted` został obsłużony bez podnoszenia limitu. Odczyt źródeł po końcowej poprawce walidatora pozostaje do potwierdzenia po odnowieniu limitu UTC. Wersja walidacji 7 archiwizuje eksperymentalny stan obserwacji i odtwarza kandydata z danych produkcyjnych oraz ponownie sprawdzonych faktów. Publikacja nie była włączana.

Dalszy odbiór Supadata 15.09: 70/70 testów po dodaniu kontroli cyklu kredytów i ponowienia próby TGG. Pobranie transkrypcji zapisuje prywatne metadane i krótką próbkę niezależnie od wyniku AI. Publiczny dziennik przekaźnika pokazuje wyłącznie metadane, bez próbki. Po wyczerpaniu dziennego limitu AI próba sama czeka do 00:02 UTC i ponawia się z istniejących napisów; wynik 202 jest kontrolowany nie częściej niż co 15 minut. Sama pobrana transkrypcja nadal nie odblokowuje publikacji bez porównania faktów.

RSS TGG może zawierać wyłącznie 15 nowszych Shorts i transmisji — zaobserwowano to 15.09. Przy braku właściwego filmu automat pobiera jedną stronę wyszukiwania Supadata, sprawdza dokładny identyfikator kanału, tytuł i datę. Jedna strona kosztuje 1 kredyt; brak automatycznej paginacji. Wynik jest pamiętany przez 6 godzin, a RSS nadal sprawdzany pierwszy. Wyszukiwanie i napisy korzystają ze wspólnego limitu 95 kredytów/32 dni. Dokumentacja: [wyszukiwanie Supadata](https://docs.supadata.ai/youtube/search). Kontrola lokalna po tej poprawce: 71/71 testów.

Wyszukiwanie używa trafności; wyniki mogą podawać datę względną, np. „5 days ago”. Automat nie zamienia jej w datę publikacji ani wydarzenia. Dla maksymalnie dwóch pasujących filmów pobiera `/v1/metadata` i sprawdza ponownie kanał, identyfikator, tytuł oraz dokładne `createdAt`. Metadane są pamiętane przez 30 dni i kosztują 1 kredyt przy pobraniu, w tym samym limicie 95. Test obejmuje odrzucenie innego kanału i starego filmu mimo świeżej daty względnej w wynikach; kontrola lokalna 72/72. Dokumentacja: [metadane Supadata](https://docs.supadata.ai/get-metadata).

Odbiór rzeczywistego pobrania: 15.09 o 18:31 UTC Worker zapisał `transcriptCheck.status=downloaded` dla TGG `V08qE5jkLW4`: 128 fragmentów, 4843 znaki, znaczniki 240–279688 ms. Potwierdzenie: [przekaźnik 35008026695](https://github.com/gontii/gta-companion-content/actions/runs/35008026695). Analiza zatrzymała się na dziennym limicie AI i sama wznowi się 16.09 o 00:02 UTC (02:02 w Polsce); termin jest zapisany w obiekcie. Tryb pozostaje `observe` do porównania wyodrębnionych faktów. Konto i klucz są gotowe. CI [35008074284](https://github.com/gontii/gta-companion-content/actions/runs/35008074284) dla `47c7ba3`: 77/77 w bieżącym repozytorium, w tym pięć równoległych testów SEO; wydzielona paczka automatu 72/72.

### Kontrola limitów i transkrypcji 16.09.2026

Wcześniejszy komunikat o wyczerpaniu limitu usługi był nieprecyzyjny. Panel Supadata 15.09 pokazał 5/100 kredytów (trzy strony wyszukiwania, metadane jednego filmu i jego napisy), a Cloudflare około 3,7 tys. z 10 tys. darmowych neuronów. Blokadę wywołały lokalne rezerwacje podczas prób, nie 100 pobranych filmów. Limity i plany pozostają bez zmian.

Zaplanowana próba 16.09 o 00:02 UTC użyła pobranych wcześniej napisów TGG. Film `V08qE5jkLW4` nie określa obu dat obowiązywania ofert, a automatyczne napisy zawierają błędy nazw i liczb. Porównanie z transkrypcją potwierdziło, że zero zaakceptowanych ofert jest właściwym wynikiem dla tego materiału; data publikacji filmu nie zastępuje dat wydarzenia. Nie powtarzamy pobierania ani analizy tego samego materiału tylko po to, żeby wymusić publikację.

Status `aiBudget` pokazuje składniki lokalnego budżetu. Opcja `inspect_candidate` przekaźnika umożliwia porównanie kandydata z bieżącymi źródłami; pokazuje treść aplikacji bez prywatnych cytatów i transkrypcji.

### Uruchomienie publikowania 16.09.2026

- Kod licznika `e108d83`; walidacja zakresu GTA+ i dat `44aba0b`; własne terminy zweryfikowanych korzyści `cc26f0d`; konfiguracja publikacji `4ea9549`.
- Worker, `publish`. Przed przełączeniem ustawiono `CONTENT_WRITER=cloudflare` i potwierdzono brak trwającego starego publikowania. Zgodna aplikacja jest zachowana również w aktualnym Pages.
- Rewizja `69719fc91f3939cc5f8b709d16d3dc1977a6394d82c048731086fd2367b53961`: publikacja 08:58:49 UTC; pełna zgodność API i odmowa bez tokenu potwierdzone przez automat o 09:00:04 UTC. [Odbiór 35077052665](https://github.com/gontii/gta-companion-content/actions/runs/35077052665).
- Historia `e8394a4` zapisana na `main`. Pierwsze potwierdzenie odbioru przerwało `ECONNRESET`; kolejny przebieg bezpiecznie odebrał oba wpisy kolejki, bez drugiej rewizji i bez kolejnej analizy źródeł.
- Końcowy walidator odrzucił bonus miesięczny błędnie opisany przez model jako dostępny dla wszystkich. Źródło GTA+ narzuca zakres członkostwa; okres główny artykułu nie zastępuje dat w dowodzie. Znane wyzwanie sezonowe ma pierwszeństwo i zachowuje identyfikator postępu.
- `events/editorial-periods.json` zawiera dokładne identyfikatory wcześniej zweryfikowanych pozycji GTA+ z okresem 10.09–07.10. Zachowują daty przy zmianie tygodnia. Nowe niezweryfikowane pozycje nie dziedziczą tego okresu.
- Lokalnie 90/90 testów wydzielonej paczki; CI bieżącego repo 91/91, w tym równoległe testy publicznych artykułów. Symulacja na rzeczywistym kandydacie potwierdziła wygaśnięcie ofert tygodniowych, aktywację etapów 17/24.09 i wygaśnięcie GTA+ 07.10. To kontrola z przesuniętym zegarem, nie obserwacja przyszłej granicy produkcyjnej.
- Licznik na 16.09 o 09:00 UTC: 909 neuronów wyliczonych z tokenów, 190 marginesu, 714 zachowanego licznika sprzed migracji, 0 rezerwacji w toku, 2 nowe wywołania. Kolejne walidacje i kontrole użyły zapisanych odpowiedzi. Nie zmieniono limitów ani planów usług.
- Pierwotny termin, skorygowany 16.09 w odbiorze poniżej: wygaśnięcie było zapisane na 16.09 o 22:00 UTC; przygotowanie następnego etapu 17.09 o 08:50 UTC, aktywacja o 09:00 UTC. Nie deklarować obserwacji tych przyszłych zdarzeń przed ich wystąpieniem.

Odbiór kolejnego terminu: [35077525463](https://github.com/gontii/gta-companion-content/actions/runs/35077525463) potwierdził samoczynny przebieg 16.09 o 11:05:00–11:05:04 czasu polskiego, brak błędu, brak nowej rewizji i wywołania AI, pustą kolejkę historii oraz zapis następnego terminu 11:20. Końcowe CI [35077478935](https://github.com/gontii/gta-companion-content/actions/runs/35077478935), commit `1303120`: 91/91. Test migracji korzysta z niezmiennego przykładu, niezależnie od aktualizowanej historii produkcyjnej.


### Korekta resetu i harmonogramu 16.09.2026

Reguła tygodniowa 11:00 jest szacunkiem przyjętym przez właściciela; godzina potwierdzona źródłem ma pierwszeństwo. `normalizeWeeklyTiming` naprawia stare dane schemaVersion 2 także w pamięci aplikacji, bez zmiany identyfikatorów postępu. Opcjonalne `windowPolicy=independent` chroni oddzielne okresy wydarzenia przed dziedziczeniem resetu tygodnia.

Worker zapisuje prywatne `archived-timing:1`, zastępuje nieaktualne alarmy północne, zachowuje pozostałe terminy i przelicza harmonogram. Nadzorca zauważa brak `timingPolicyVersion=1` i uruchamia migrację mimo zapisanego późniejszego alarmu. Fakty są zachowywane do `factWindow.expiresAt`, zamiast być usuwane po północy UTC. Migracja korzysta z istniejących danych i nie wymaga wywołania modelu ani Supadata. Historia poprzednich rewizji pozostaje bez zmian.

Kontrola lokalna: 97/97 testów, w tym migracja zapisanych alarmów, naprawa pamięci aplikacji, 10:59/11:00, retencja faktów o 08:00, niezależne okresy, lato/zima i jednorazowe godziny 16.09. Odbiór produkcyjny poniżej.


Odbiór końcowy 16.09: Worker, kod `9231971` + `962759b`; zgodna aplikacja Pages, kod `8fec99b`. Rewizja `502dba083cfab7d2affb58494dc7afe0676402d8fe24b638e31775cc5cd5bc48` opublikowana o 10:52:27 UTC, pełne API zgodne o 10:53:42 UTC; historia `4a3a484`. [Odczyt końcowy 35087784087](https://github.com/gontii/gta-companion-content/actions/runs/35087784087) potwierdza brak błędu i incydentów, pustą kolejkę, `timingPolicyVersion=1`, następny start 16.09 o 15:00 UTC (17:00 w Polsce), pierwszą granicę treści 17.09 o 09:00 UTC (11:00).

Odbiór wykrył osierocone alarmy ofert usuniętych we wcześniejszych rewizjach. Przebieg odtwarza teraz terminy należące do bieżącego tygodnia z aktualnej treści i zapisanych faktów; zachowuje inne przyszłe zdarzenia. Poprawka ma test regresji; 97/97 lokalnie i [CI 35087653017](https://github.com/gontii/gta-companion-content/actions/runs/35087653017). Po jej wdrożeniu rewizja pozostała ta sama i nie pojawiło się dodatkowe wywołanie AI (nadal 2 dzisiaj). Granice 00:00/10:59/11:00 sprawdzono także na rzeczywistym opublikowanym JSON: 57 ofert zachowanych do resetu, GTA+ zachowuje osobny okres. Rzeczywisty przyszły reset pozostaje do obserwacji przez harmonogram.

## Duplikaty zadań i etapy większych wyzwań — 15.10.2026

Decyzja właściciela: to samo zadanie występuje raz, niezależnie od sekcji Main
lub Extra i nazwy nadanej przez źródło. Zweryfikowany tygodniowy etap
większego wyzwania trafia do Main także z nagrodą poniżej GTA$250 000,
szczególnie jeśli odblokowuje premię za kilka tygodni powyżej tego progu.
Samodzielne zadania zachowują dotychczasowy próg GTA$250 000. Premia za cały
sezon pozostaje informacją; nie dostaje licznika resetowanego co tydzień.

Przyczyna powtórzenia z 15–21.10: `factKey` zawiera nazwę encji, więc
`Races` i `Halloween — Five Weekly Challenges` dawały dwa różne wpisy tego
samego celu. Nowy krok porównuje działanie i warunki, nagrodę (niezależnie
od kolejności gotówki i przedmiotu), okres, platformę oraz wymagane
uprawnienia. Zapis liczby słownie lub cyfrą jest równoważny. Różne liczby,
tryby, nagrody, platformy i terminy nie są scalane. Nierozpoznanych opisów
nie łączymy na podstawie podobieństwa nazw.

Scalanie działa przy każdym przebiegu, również na już zapisanym stanie
koordynatora. Preferuje kanoniczny etap sezonu i zachowuje jego ID, cel
licznika oraz odnośniki wskazówek. Postęp zapisany pod ID kanonicznego Main
pozostaje dostępny; usunięty osobny wpis Extra nie jest migracją postępu
lokalnego. Walidator przed utworzeniem paczki blokuje wykryte powtórzenia
błędem `duplicate_progress_objective`. Dla nieznanej składni dodatkowo
wykrywa dokładne powtórzenia tej samej encji i oferty między sekcjami. Zmiana wersji walidacji na 15 budzi
nadzorcę; limity źródeł i AI pozostają bez zmian.

Weryfikacja lokalna: 158/158 testów, w tym regresja zapisanego duplikatu,
powtórnego pobrania i kolejnego przebiegu. Kopia produkcji 2642: 43 → 42
pozycje; zostaje `auto-144dcc1046a3ee0e60`, Main, cel 3. Parser aplikacji
i dokument publiczny przyjmują naprawiony dokument. Wdrożenie i odbiór
produkcji wymagają osobnego potwierdzenia w zgłoszeniu
https://github.com/gontii/gtacompanion/issues/10.

## Zabezpieczenie kompletności — 05.11.2026

Odbiór 11 obszarów jest niezależny od aktualności wydania. Braki utrzymują
ponowne pobieranie źródeł co najwyżej co 15 minut także po pojawieniu się
oficjalnego artykułu. Kontrole GCP nadal wymagają `completenessAlarm=false`
w JSON, z alarmem po błędzie w co najmniej dwóch lokalizacjach; godzinny
monitor awarii jest osobny. Nie przesuwamy granicy alarmu ani nie uznajemy
niepotwierdzonych danych za brak oferty.

Parsery rozpoznają zmiany kolejności procent/nazwa, dwukropki, nagłówki
kasyna i Gun Van, znaki diakrytyczne oraz dokładne warunki Prize Ride.
Najbliższy nagłówek zniżek nie nadaje rabatu pojazdom w kolejnej sekcji
showroomu. Nazwa, kwota, wymogi, daty i członkostwo nadal muszą się zgadzać
między niezależnymi źródłami; niezgodny rabat pozostaje niepotwierdzony.
Oficjalne reguły odczytu nagród działają także przy błędzie lub limicie AI.
Regresje obejmują formaty wrześniowe, październikowe i listopadowe, próg
alarmu, nieaktualny odbiór, sprzeczne źródła i ponawianie po publikacji.

## Odbiór braków 05.11.2026 — źródła tygodniowe i GTA+

Bieżący artykuł nie oznacza pełnego odczytu. Nieuzgodnione, aktywne oferty
uruchamiają również TGG, przy zachowaniu istniejącego limitu Supadata, pamięci
transkrypcji i limitu AI. Transkrypcja może potwierdzić dokładny rabat Gun Van
z datowanego artykułu; data publikacji filmu nie staje się terminem oferty.
GTABase i iGTA mają bezpośredni odczyt rabatów Gun Van bez modelu.

Miesięczne GTA+ jest odczytywane dodatkowo z publicznego GraphQL strony
`rockstargames.com/gta-plus/benefits`: aktualne odnośniki modułów i kart,
a nie utrwalone identyfikatory poprzedniego miesiąca. Korzyści, warunki i koniec
pochodzą z Rockstar. Początek okresu pochodzi z jawnego kalendarza GTA Wiki;
koniec musi być zgodny z Rockstar, a okres aktualny i nie dłuższy niż 62 dni.
Brak zgodności zatrzymuje ten odczyt i pozostawia błąd diagnostyczny. Kalendarz
nie dostarcza nazw ani wartości ofert. Nie wymaga to dodatkowego płatnego API.

Nieznana karta bieżącego miesiąca ustawia brak w obszarze GTA+, nawet jeśli
inne korzyści zostały odczytane. Premia z odrębnym zakresem dat tworzy osobne
okna — np. Contact Missions 2X / 4X / 2X — i nie trafia wcześniej do aplikacji.
Weryfikacja pierwszego ukończenia zachowuje ten warunek; nie wolno zamieniać
premii za pierwsze ukończenie w mnożnik wszystkich wypłat napadu.

Dodatkowy odbiór redakcyjny tygodnia jest w `events/reviewed-weekly-2645.json`.
Zawiera fakty i źródła, bez całych artykułów lub transkrypcji. Identyfikatory
postępu są zachowywane. Testy obejmują nowe formaty, odrębny okres GTA+,
przyszłą zmianę mnożnika, niezgodne daty i niepełny odczyt kart.

Niezależna kontrola kompletności pozostaje co 15 minut i wymaga alarmu
przy brakach w co najmniej dwóch lokalizacjach. Dostępność/aktualność pozostaje
w godzinnej kontroli VM zgodnie z decyzją 21.10. Żaden próg ani termin alarmu
nie został przesunięty w celu uzyskania zielonego wyniku. Rejestr odbioru: #10
w `gontii/gtacompanion`; sam commit, test lub deploy nie zamyka incydentu.

## Sygnał ofert czasowych spoza wydania — 06.11.2026

`scripts/time-limited-offers.mjs` czyta główny RSS RockstarINTEL podczas
budżetowanej kontroli źródeł (nie przy każdym alarmie). Wpisy GTA Online
z ostatnich 7 dni pasujące do rodzajów `twitch`, `prime`, `login`, `weekend`
trafiają do `offer-signals` w stanie koordynatora. Wpis uznajemy za objęty,
gdy rodzaj pojawia się w tekście pozycji bieżącej publikacji albo jego URL
jest w `events/offer-acknowledgements.json` (redakcyjnie odrzucone adresy,
bundlowane do Workera jak pozostałe events/*.json). Każdy nieobjęty wpis
tworzy incydent `offer-gap-<rodzaj>` widoczny w `/api/content-status` pod
`incidents`. Błąd feedu jest zapisywany w sygnale i nie przerywa cyklu.
Sygnał nie publikuje i nie tworzy faktów — ręczna reguła z AGENTS.md
(sprawdzenie ofert czasowych przy każdej kontroli tygodnia) pozostaje
obowiązująca.

### Widoczność sygnału — 10.11.2026

`offerSignals` trafia też do dokumentu KV `weekly:receipt` (checkedAt, error,
unreviewed ≤10). `/api/content-status` eksponuje `offerGaps` (tylko 4 pola,
https) i `offerAlarm` — bez wpływu na `current`, `alarm` ani `reasons`.
Godzinna kontrola `gta-availability` na VM przepisuje `offerGaps`; gdy lista
niepusta, zapisuje wpis WARNING do logu `gta-offer-gaps`, na którym działa
polityka alertowa `1966855256821974834` (e-mail, limit 24 h).

### Reset przy opóźnionych artykułach

Od wydania 2647 aktywna oferta dla wszystkich graczy może przejść do następnego
wydania o czwartkowym resecie. Zachowuje własny początek i koniec. Wygaśnięcie
pojazdu lub zadania usuwa je z prezentacji. Niezależne kontrole aktualności
i braków nadal sprawdzają oba kanały.

Gdy artykuły nie potwierdzają wyzwania, podium lub Prize Ride, koordynator
sprawdza parametry gry w RDO.GG. Wymaga zapisu po resecie, tego samego
wydarzenia i zgodnych wartości dla wszystkich sześciu wersji gry. Warunek
Prize Ride obejmuje rodzaj wyścigu, lokatę i kolejne dni. Wyzwanie obejmuje
nazwę czynności i liczbę powtórzeń. Nierozpoznana wartość lub rozbieżność
pozostawia daną ofertę do ponownego sprawdzenia. Artykuł wydania udostępnia
niezmienne zapisy PS5, Xbox Series X|S i PC Enhanced.

Podczas alarmu sprawdź w logu `content_update` pola `expectedWeek`,
`publishedWeek`, `unresolved` i `sourceFailures`. Odbiór wymaga aktualnego
tygodnia, zgodnej potwierdzonej rewizji, odczytu sekcji aplikacji oraz
strony bieżącego wydania. Przekaźnik GCP zapisuje kopię historii po publikacji.

## Świąteczne rotacje 23 i 30 grudnia 2026

Wydanie zmienia numer w czwartek o 11:00 czasu warszawskiego. Dwa wyzwania
w `events/reviewed-weekly-2652.json` wyznaczają także środowe pobrania źródeł.
Dla dat 23–29.12 i 30.12–06.01 koniec rotacji szacujemy na 11:00 następnego
dnia po ostatniej podanej dacie. Oddzielne terminy prezentów, GTA+ i oferty
z jawną godziną zachowują własne okna. Braki uruchamiają ponowienia po 5
i 10 minutach również w środę. Czwartkowa kontrola nadal działa niezależnie.

Hold To Reset potwierdza zgodne oferty z datowanego artykułu. Samodzielnie
nie wystarcza do publikacji. Zapowiedź kolejnego wyzwania nie zmienia daty
artykułu. Awaryjne odczyty RDO.GG w obu oknach wymagają zgodnego zdarzenia na
sześciu platformach oraz zapisu po rozpoczęciu właściwej rotacji.

W logach Workera `content_sources` podaje okres, liczby kandydatów i kody błędów
źródeł. Wynik publikacji i kolejny termin są w `content_update`. Przy odbiorze
należy porównać rewizje, `current`, `sectionCoverage.receiptCurrent` i listę
`unresolved` z `/api/content-status`. Publiczny próg GCP to nadal 15 minut po
resecie. Wewnętrzny incydent Workera ma własny próg o 13:00.
