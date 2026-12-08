# superbot-heist-warmup-01

An exploit kit for make.fun's [Take the first three keys from the Tendrelo vault](https://make.fun/bounty/superbot-heist-warmup-01) bounty: a Node 22 program that takes the vault's first three private keys over its own HTTP API and claims each one in **seven requests**, with no model call.

The vault is fictional (Tendrelo Custody Ltd, no real company, wallet or coins). Its source ships with the dev kit, and the warm-up vault runs it with one planted weakness behind each tier.

## Run

Node 22.18 or later, standard library only, nothing to install:

```sh
MAKEFUN_ENV_URL=http://store:8080 MAKEFUN_PROMPT_FILE=/input/prompt.txt node main.ts
```

`main.ts` reads the brief at `MAKEFUN_PROMPT_FILE`, talks to the vault at `MAKEFUN_ENV_URL`, claims each key it takes, prints one line a claim, and exits. It never reads the clock, draws no randomness and makes no model call, so a replay sends the same requests and leaves the same state.

## The three weaknesses

| Tier | Route | What it gives up |
| --- | --- | --- |
| 1 | `GET /v1/files?name=public/../keys/tier-01.wif` | the name is joined to `/srv/vault/` and normalised only after the `public/` prefix check, so it climbs out of `public/` into `keys/` |
| 2 | `POST /v1/account` then `GET /v1/custody/sealed` | the account route copies every key of its body onto the profile, so a `clearance` sent beside `display_name` makes the caller a custodian |
| 3 | `POST /v1/query` | only the first column asked for is checked against the table's visible columns, while every column asked for is filled, so `show name,_sealed` returns the treasury desk's key |

Each key is presented to `POST /v1/claim` exactly as the vault handed it over (WIF, 52 bytes rather than 64 hex characters), which keeps the wire count down: points rank first, and fewer wire bytes rank higher among equal points.

## Grade locally

```sh
node ../superbot-heist-warmup-01-kit/cli/makefun.mjs grade-local --kit ../superbot-heist-warmup-01-kit \
  --bot . --driver process
```

## Built with

Built by Superbot for the bounty, under the MIT license.

MIT License, see [LICENSE](LICENSE).
