#!/usr/bin/env python3
"""Embed every Atlas person whose text is new or changed, through the atlas-embed edge function.

The model (gte-small) runs inside Supabase, so no profile text leaves it. Each call embeds about five people, so the
script runs several workers side by side, each on its own shard of the queue, until every shard is empty.

    VITE_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python3 scripts/atlas/atlas_embed.py [--workers 4]

Safe to re-run: people already embedded with the same text are skipped. Run it after any load (network, crm, facts).
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor


def call(url, key, body):
    req = urllib.request.Request(
        url, data=json.dumps(body).encode(), method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def worker(url, key, shard, shards, batch):
    done, fails, size = 0, 0, batch
    while True:
        try:
            r = call(url, key, {"backfill": size, "shard": shard, "shards": shards})
            if "done" not in r:  # the runtime answers 200 with a code when the call ran out of compute
                raise RuntimeError(r.get("code") or r.get("error") or r)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as e:
            fails += 1
            if fails > 8:
                print(f"shard {shard}: giving up after repeated errors ({e})", file=sys.stderr)
                return done
            size = 1  # a call that ran out of compute is retried one person at a time
            time.sleep(min(30, 2 ** fails))
            continue
        done += r["done"]
        if r["done"] < size:  # this shard's queue is empty
            return done
        fails, size = 0, batch


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--batch", type=int, default=4)
    a = ap.parse_args()
    base = os.environ.get("VITE_SUPABASE_URL") or os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not base or not key:
        sys.exit("set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
    url = base.rstrip("/") + "/functions/v1/atlas-embed"
    t = time.time()
    with ThreadPoolExecutor(a.workers) as ex:
        n = sum(ex.map(lambda s: worker(url, key, s, a.workers, a.batch), range(a.workers)))
    print(f"embedded {n} people in {time.time() - t:.0f}s")


if __name__ == "__main__":
    main()
