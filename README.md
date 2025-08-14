# Tiny Cache Service

A lightweight in-memory caching service with LRU eviction, per-key TTL, and a simple HTTP API.

## Features
- **Set / Get / Delete** keys
- **Multi-set / Multi-get**
- **Increment** numeric values
- **Per-key TTL** (lazy expiration)
- **LRU eviction policy**
- **Stats** endpoint
- **manual sweep** of expired keys

---

## Installation
```bash
npm install
