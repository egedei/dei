# dei – Plattform für Busunternehmen

B2B-SaaS-Plattform für Fahrtenplanung, Ticketverkauf am Schalter, Flottenverwaltung und Auswertungen von Fernbusunternehmen. Die Plattform wird von den Mitarbeitenden und der Geschäftsführung eines Busunternehmens genutzt. Entwickelt seit September 2026 von Ege Değirmenci (RWTH Aachen, Computer Engineering).

## Funktionen
- Mandantenfähig (Multi-Tenant): mehrere Busunternehmen auf einem System, Daten strikt getrennt (siehe `backend/tests/test_tenant_izolasyonu.py`)
- Fahrten, Linien, Fahrzeuge, Sitzplatzvergabe, Ticketverkauf und -storno
- Preise pro Haltestelle und Vertriebskanal
- Rollen- und Rechtekonzept (RBAC), Zwei-Faktor-Schritt, Anmeldeschutz und Rate-Limiting
- Kassenbuch, Einnahmen/Ausgaben, Berichte und Dashboard
- Plattform-Verwaltung: Firmen, Lizenzen, Module, Einladungen, Audit-Log
- Schnittstellen (in Arbeit): staatliches Meldesystem U-ETDS (SOAP) und E-Rechnung

## Technik
| Bereich | Technologie |
|---|---|
| Backend | Python, FastAPI, SQLAlchemy (async), Alembic-Migrationen |
| Datenhaltung | PostgreSQL 16, Redis 7 |
| Frontend | React, Vite, Tailwind CSS |
| Infrastruktur | Docker / Docker Compose, Caddy (Reverse Proxy, HTTPS) |
| Qualität | pytest (Backend-Tests), ruff, black, GitHub Actions (CI) |

## Struktur
```
backend/app/        FastAPI-Anwendung (routers, models, Sicherheit, Integrationen)
backend/migrations/ Alembic-Migrationen
backend/tests/      pytest-Tests (API, Rechte, Mandantentrennung, Sicherheit)
frontend/src/       React-Oberfläche
deploy/             Caddy-Konfiguration
docker-compose*.yml Entwicklungs- und Produktionsumgebung
.github/workflows/  CI: Tests und Code-Qualität bei jedem Push
```

## Lokal starten
```bash
docker compose up -d                       # PostgreSQL und Redis
cd backend && pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload              # API-Doku unter /docs
cd ../frontend && npm install && npm run dev
```
Konfiguration über Umgebungsvariablen, siehe `.env.example`.

## Hinweis
Der Quellcode ist mit KI-gestützten Werkzeugen entstanden; Anforderungen, Datenmodell und Produktentscheidungen stammen von mir. Kommentare im Code sind überwiegend auf Türkisch.
