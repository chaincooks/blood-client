// The on-chain half of Blood Client: the entrypoint, traps and syscalls a Blood program links against.
// This file is trusted code. It's kept small so you can read all of it.
typedef unsigned char u8;
typedef unsigned int u32;
typedef unsigned long long u64;
typedef long long i64;

// sBPF v3 calls syscalls by the Murmur3 hash of their name.
#define SYSCALL(ret, name, id, ...) static ret (*const name)(__VA_ARGS__) = (void *)id
SYSCALL(void, sys_abort, 0xb6fc1a11, void);
SYSCALL(void, sys_log, 0x207559bd, const u8 *, u64);
SYSCALL(void, sys_log_64, 0x5c2a3178, u64, u64, u64, u64, u64);
SYSCALL(u64, sys_clock, 0xd56b5fe9, void *);
SYSCALL(u64, sys_derive, 0x9377323c, const void *, u64, const u8 *, u8 *);
SYSCALL(u64, sys_invoke, 0xa22b9c85, const void *, const void *, u64, const void *, u64);
SYSCALL(void, sys_memcpy, 0x717cc4a3, void *, const void *, u64);
SYSCALL(void, sys_memmove, 0x434371f8, void *, const void *, u64);
SYSCALL(void, sys_memset, 0x3770fb22, void *, u8, u64);

// LLVM turns some loops and copies into calls to these.
__attribute__((used)) void *memcpy(void *d, const void *s, u64 n) { sys_memcpy(d, s, n); return d; }
__attribute__((used)) void *memmove(void *d, const void *s, u64 n) { sys_memmove(d, s, n); return d; }
__attribute__((used)) void *memset(void *d, int c, u64 n) { sys_memset(d, (u8)c, n); return d; }

// ---- Traps ----------------------------------------------------------------------------------

struct site { const u8 *fn; u32 expr; };

static void log_str(const u8 *s) {
    u64 n = 0;
    while (n < 200 && s[n]) n++;
    sys_log(s, n);
}

__attribute__((noreturn, noinline)) static void die(const char *what, const struct site *at) {
    log_str((const u8 *)what);
    if (at) log_str(at->fn);
    sys_abort();
    __builtin_unreachable();
}

#define TRAP(name) \
    __attribute__((noreturn, noinline)) void __blood_trap_##name(const struct site *at) { die("blood trap: " #name " in", at); }
TRAP(integer_overflow)
TRAP(division_by_zero)
TRAP(shift_out_of_bounds)
TRAP(bounds_check)
TRAP(requires_violation)
TRAP(ensures_violation)
TRAP(step_budget_exceeded)
TRAP(assertion_failed)
TRAP(utf8_boundary)
TRAP(empty_read)
TRAP(change_under_view)

__attribute__((noreturn, noinline)) void __blood_trap_bounds(const struct site *at, u64 i, u64 n) {
    sys_log_64(i, n, 0, 0, 0);
    die("blood trap: bounds_check (index, length above) in", at);
}
__attribute__((noreturn, noinline)) void __blood_trap_overflow_among(const void *sites, u32 n) {
    (void)sites; (void)n;
    die("blood trap: integer_overflow", 0);
}

// Blood wraps each exported function in arena bookkeeping. Programs here never open an arena, so
// that state is constant and the optimizer deletes the wrapper. Anything that needs a real heap
// has no definition in this file, and `bloodc build` reports it.
const u64 __blood_rt_tls[64] __attribute__((aligned(16))) = {0};
void *const __blood_arena_base = 0;
const u64 __blood_arena_wm = 0;
// Where an empty slice points.
const u8 __blood_buf_empty[8] __attribute__((aligned(64))) = {0};
void __blood_export_enter(void *f, void *owned, u64 wm) { (void)f; (void)owned; (void)wm; }
void __blood_export_leave(void *f) { (void)f; }
void __blood_arena_restore(u64 wm) { (void)wm; }
void __blood_arena_foreign_exit(void) {}

// ---- Account records ------------------------------------------------------------------------

enum { MAX_ACCOUNTS = 64, SIGNER = 1, WRITABLE = 2, EXEC = 3, KEY = 8, OWNER = 40, LAMPORTS = 72, DATA_LEN = 80, DATA = 88, GROW = 10240 };

static u64 get64(const u8 *p) { return *(const u64 *)p; }

extern u64 program(u8 *mem, u64 mem_len, const u64 *accs, u64 accs_len, const u64 *at, u64 at_len);

// Walks the loader's input once and gives Blood the block, each account's offset, and where the
// instruction data and program address are.
u64 entrypoint(u8 *mem) {
    u64 accs[MAX_ACCOUNTS];
    u64 at[3];
    u64 n = get64(mem), o = 8;
    if (n > MAX_ACCOUNTS) die("bloodc: too many accounts (64 is the limit)", 0);
    for (u64 i = 0; i < n; i++) {
        u8 dup = mem[o];
        if (dup != 0xff) {
            // The loader only ever points back at an earlier account.
            if (dup >= i) die("bloodc: malformed input", 0);
            accs[i] = accs[dup];
            o += 8;
            continue;
        }
        accs[i] = o;
        o += DATA + get64(mem + o + DATA_LEN) + GROW;
        o = (o + 7) & ~7ull;
        o += 8;  // rent epoch
    }
    at[1] = get64(mem + o);
    at[0] = o + 8;
    at[2] = at[0] + at[1];
    return program(mem, at[2] + 32, accs, n, at, 3);
}

// ---- Syscalls -------------------------------------------------------------------------------

void bloodc_log(const u8 *msg, u64 len) { sys_log(msg, len); }
void bloodc_log_u64(u64 a, u64 b, u64 c, u64 d, u64 e) { sys_log_64(a, b, c, d, e); }

i64 bloodc_unix_time(void) {
    struct { u64 slot; i64 epoch_start; u64 epoch, leader_epoch; i64 now; } clock;
    if (sys_clock(&clock)) die("bloodc: no clock", 0);
    return clock.now;
}

struct seed { const u8 *p; u64 n; };
struct signer { const struct seed *seeds; u64 n; };
struct meta { const u8 *key; u8 writable, signer; };
struct ix { const u8 *program; const struct meta *metas; u64 metas_len; const u8 *data; u64 data_len; };
struct info { const u8 *key; u64 *lamports; u64 data_len; u8 *data; const u8 *owner; u64 rent_epoch; u8 signer, writable, exec; };

enum { MAX_SEEDS = 8 };

// Seeds arrive as `[len, bytes...]` repeated. Returns how many, or -1 if they're malformed.
static i64 read_seeds(const u8 *s, u64 len, struct seed *out) {
    u64 o = 0, n = 0;
    while (o < len) {
        u64 l = s[o++];
        if (n == MAX_SEEDS || l > 32 || l > len - o) return -1;
        out[n].p = s + o;
        out[n++].n = l;
        o += l;
    }
    return (i64)n;
}

u64 bloodc_derive(const u8 *seeds, u64 seeds_len, const u8 *program_id, u64 program_len, u8 *out, u64 out_len) {
    struct seed s[MAX_SEEDS];
    i64 n = read_seeds(seeds, seeds_len, s);
    if (n < 0 || program_len != 32 || out_len != 32) return 1;
    return sys_derive(s, (u64)n, program_id, out);
}

static const u8 SYSTEM[32] = {0};

static void describe(u8 *mem, u64 at, struct info *a) {
    u8 *r = mem + at;
    a->key = r + KEY;
    a->lamports = (u64 *)(r + LAMPORTS);
    a->data_len = get64(r + DATA_LEN);
    a->data = r + DATA;
    a->owner = r + OWNER;
    a->rent_epoch = 0;
    a->signer = r[SIGNER];
    a->writable = r[WRITABLE];
    a->exec = r[EXEC];
}

__attribute__((noinline)) static u64 call_system(u8 *mem, const u64 *who, u64 n, const u8 *data, u64 len, const u8 *seeds, u64 seeds_len, u64 signers) {
    struct info infos[2];
    struct meta metas[2];
    struct seed s[MAX_SEEDS];
    for (u64 i = 0; i < n; i++) {
        describe(mem, who[i], &infos[i]);
        metas[i].key = infos[i].key;
        metas[i].writable = 1;
        metas[i].signer = (u8)((signers >> i) & 1);
    }
    i64 count = read_seeds(seeds, seeds_len, s);
    if (count < 0) return 1;
    struct signer signer = {s, (u64)count};
    struct ix ix = {SYSTEM, metas, n, data, len};
    return sys_invoke(&ix, infos, n, &signer, count > 0 ? 1 : 0);
}

static void put32(u8 *p, u32 v) { for (int i = 0; i < 4; i++) p[i] = (u8)(v >> (8 * i)); }
static void put64(u8 *p, u64 v) { for (int i = 0; i < 8; i++) p[i] = (u8)(v >> (8 * i)); }

// An offset from Blood is only ever one `entrypoint` produced, but check it all the same.
static int bad_record(u64 at, u64 mem_len) { return mem_len < DATA || at > mem_len - DATA; }

u64 bloodc_transfer(u8 *mem, u64 mem_len, u64 from, u64 to, u64 lamports, const u8 *seeds, u64 seeds_len) {
    if (bad_record(from, mem_len) || bad_record(to, mem_len)) return 1;
    u8 data[12];
    u64 who[2] = {from, to};
    put32(data, 2);
    put64(data + 4, lamports);
    return call_system(mem, who, 2, data, 12, seeds, seeds_len, 1);
}

u64 bloodc_create(u8 *mem, u64 mem_len, u64 payer, u64 fresh, u64 lamports, u64 space, const u8 *owner, u64 owner_len, const u8 *seeds, u64 seeds_len) {
    if (bad_record(payer, mem_len) || bad_record(fresh, mem_len) || owner_len != 32) return 1;
    u8 data[52];
    u64 held = get64(mem + fresh + LAMPORTS);
    if (held == 0) {
        u64 who[2] = {payer, fresh};
        put32(data, 0);
        put64(data + 4, lamports);
        put64(data + 12, space);
        for (int i = 0; i < 32; i++) data[20 + i] = owner[i];
        return call_system(mem, who, 2, data, 52, seeds, seeds_len, 3);
    }
    // CreateAccount refuses an address that already holds lamports, so anyone could block a
    // predictable address by sending it one. Fund, allocate and assign instead.
    if (held < lamports) {
        u64 r = bloodc_transfer(mem, mem_len, payer, fresh, lamports - held, seeds, 0);
        if (r) return r;
    }
    put32(data, 8);
    put64(data + 4, space);
    u64 r = call_system(mem, &fresh, 1, data, 12, seeds, seeds_len, 1);
    if (r) return r;
    put32(data, 1);
    for (int i = 0; i < 32; i++) data[4 + i] = owner[i];
    return call_system(mem, &fresh, 1, data, 36, seeds, seeds_len, 1);
}

enum { MAX_CALL_ACCOUNTS = 16 };

// Calls any program. `program` is an account record too, so its address is one the runtime loaded.
u64 bloodc_invoke(u8 *mem, u64 mem_len, u64 program_at, const u64 *who, u64 n, const u8 *flags, u64 flags_len, const u8 *data, u64 data_len, const u8 *seeds, u64 seeds_len) {
    struct info infos[MAX_CALL_ACCOUNTS];
    struct meta metas[MAX_CALL_ACCOUNTS];
    struct seed s[MAX_SEEDS];
    if (bad_record(program_at, mem_len) || n > MAX_CALL_ACCOUNTS || flags_len != n) return 1;
    for (u64 i = 0; i < n; i++) {
        if (bad_record(who[i], mem_len)) return 1;
        describe(mem, who[i], &infos[i]);
        metas[i].key = infos[i].key;
        metas[i].signer = flags[i] & 1;
        metas[i].writable = (flags[i] >> 1) & 1;
    }
    i64 count = read_seeds(seeds, seeds_len, s);
    if (count < 0) return 1;
    struct signer signer = {s, (u64)count};
    struct ix ix = {mem + program_at + KEY, metas, n, data, data_len};
    return sys_invoke(&ix, infos, n, &signer, count > 0 ? 1 : 0);
}
