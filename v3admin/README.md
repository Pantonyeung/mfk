# MFK Admin V3 client

This directory contains the reviewed Admin V3 client assets used by the
`mfk-admin` service. It is deliberately client-only: the existing
`v2admin/worker.ts` remains the sole Worker, session authority, canonical Admin
configuration authority, Durable Object owner, R2 binding owner and Keeta
runtime host.

Status: PREPARE candidate. No production deployment is implied by this source.

## State ownership

- canonical configuration and operational reads: existing server APIs, cached
  in TanStack Query only
- server mutations: existing Admin Draft, publish and rollback contracts
- local form/UI state: React/Zustand, never canonical truth
- authentication: 24-hour server session in a host-only HttpOnly cookie; only
  the safe session view is held in memory
- remembered device: separate rotating server credential in a host-only
  HttpOnly cookie; local storage contains only the non-secret device ID
- realtime: no fixed business polling; lifecycle/reconnect/manual invalidation
  causes canonical refetch

There is no V3 Worker, Wrangler deployment, database, Durable Object, R2 bucket
or Keeta implementation in this directory. Product image upload remains visibly
unbound in this C50 integration candidate.

## Commands

```bash
npm install --no-audit --no-fund --legacy-peer-deps --package-lock=false
npm test
npm run typecheck
npm run build
```
