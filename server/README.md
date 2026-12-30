# Portfolio Draft Server (Node.js + Express.js + MongoDB)

Standalone backend for persisting portfolio runtime drafts in MongoDB via Mongoose.

## Setup

```bash
cd server
npm install
cp .env.example .env
```

Update `MONGODB_URI` in `.env` (local MongoDB or MongoDB Atlas), then start the dev server:

```bash
npm run dev
```

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check |
| `GET` | `/api/drafts/:key` | Fetch a saved draft by key |
| `PUT` | `/api/drafts/:key` | Create or update a draft (`{ portfolio, updatedBy? }`) |
| `DELETE` | `/api/drafts/:key` | Delete a draft by key |

If `DRAFT_API_KEY` is set in `.env`, send it in the `x-api-key` header on all `/api/drafts/*` requests.

## Example

```bash
curl -X PUT http://localhost:4000/api/drafts/default \
  -H "Content-Type: application/json" \
  -d '{"portfolio":{"profile":{"name":"Vishal"}},"updatedBy":"vsvshinde1994"}'
```
