type Millis = number;

class NodeEntry<K, V> {
    constructor(
        public key: K,
        public value: V,
        public expireAt: number | null,
        public prev: NodeEntry<K, V> | null = null,
        public next: NodeEntry<K, V> | null = null
    ) { }
}

export class LruTtlCache<K, V> {
    private map = new Map<K, NodeEntry<K, V>>();
    private head: NodeEntry<K, V> | null = null;
    private tail: NodeEntry<K, V> | null = null;
    private _size = 0;
    private _hits = 0;
    private _misses = 0;
    private _evictions = 0;

    constructor(private capacity: number = 1000, private defaultTtlMs: Millis | null = null) {
        if (capacity <= 0) throw new Error("capacity must be > 0");
    }

    size() { return this._size; }
    stats() {
        return {
            size: this._size,
            capacity: this.capacity,
            hits: this._hits,
            misses: this._misses,
            evictions: this._evictions
        };
    }

    private isExpired(e: NodeEntry<K, V>): boolean {
        return e.expireAt !== null && e.expireAt <= Date.now();
    }

    private detach(e: NodeEntry<K, V>): void {
        if (e.prev) e.prev.next = e.next; else this.head = e.next;
        if (e.next) e.next.prev = e.prev; else this.tail = e.prev;
        e.prev = e.next = null;
    }

    private attachFront(e: NodeEntry<K, V>): void {
        e.prev = null; e.next = this.head;
        if (this.head) this.head.prev = e;
        this.head = e;
        if (!this.tail) this.tail = e;
    }

    private removeNode(e: NodeEntry<K, V>): void {
        this.detach(e);
        this.map.delete(e.key);
        this._size--;
    }

    private evictIfNeeded(): void {
        while (this._size > this.capacity && this.tail) {
            const victim = this.tail;
            this.removeNode(victim);
            this._evictions++;
        }
    }

    private getOrPurge(k: K): NodeEntry<K, V> | null {
        const e = this.map.get(k);
        if (!e) return null;
        if (this.isExpired(e)) {
            this.removeNode(e);
            return null;
        }
        return e;
    }

    get(k: K): V | undefined {
        const e = this.getOrPurge(k);
        if (!e) { this._misses++; return undefined; }
        this._hits++;

        this.detach(e); this.attachFront(e);
        return e.value;
    }

    set(k: K, v: V, ttlMs?: Millis | null): void {
        const now = Date.now();
        const expireAt =
            ttlMs === null ? null :
                typeof ttlMs === "number" ? now + ttlMs :
                    this.defaultTtlMs !== null ? now + this.defaultTtlMs : null;

        let e = this.map.get(k);
        if (e) {
            e.value = v; e.expireAt = expireAt;
            this.detach(e); this.attachFront(e);
            return;
        }
        e = new NodeEntry(k, v, expireAt);
        this.attachFront(e);
        this.map.set(k, e);
        this._size++;
        this.evictIfNeeded();
    }

    del(k: K): boolean {
        const e = this.map.get(k);
        if (!e) return false;
        this.removeNode(e);
        return true;
    }

    mget(keys: K[]): (V | undefined)[] {
        return keys.map(k => this.get(k));
    }

    mset(entries: Array<{ key: K; value: V; ttlMs?: Millis | null }>): void {
        for (const { key, value, ttlMs } of entries) this.set(key, value, ttlMs);
    }

    incr(k: K, delta = 1): number {
        const current = this.get(k);
        const currNum = typeof current === "number" ? (current as unknown as number) : 0;
        const next = currNum + delta;

        const e = this.map.get(k);
        const ttlRemaining = e && e.expireAt ? Math.max(0, e.expireAt - Date.now()) : undefined;
        this.set(k, next as unknown as V, ttlRemaining ?? undefined);
        return next;
    }

    sweep(limit = 1000): number {
        let removed = 0;
        let node = this.tail;
        const now = Date.now();
        while (node && removed < limit) {
            const prev = node.prev;
            if (node.expireAt !== null && node.expireAt <= now) {
                this.removeNode(node);
                removed++;
            }
            node = prev;
        }
        return removed;
    }
}
